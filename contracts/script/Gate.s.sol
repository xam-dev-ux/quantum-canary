// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {Vm} from "forge-std/Vm.sol";
import {IPoolManager} from "v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "v4-core/src/interfaces/IHooks.sol";
import {Hooks} from "v4-core/src/libraries/Hooks.sol";
import {LPFeeLibrary} from "v4-core/src/libraries/LPFeeLibrary.sol";
import {TickMath} from "v4-core/src/libraries/TickMath.sol";
import {PoolKey} from "v4-core/src/types/PoolKey.sol";
import {Currency} from "v4-core/src/types/Currency.sol";
import {ModifyLiquidityParams, SwapParams} from "v4-core/src/types/PoolOperation.sol";
import {PoolSwapTest} from "v4-core/src/test/PoolSwapTest.sol";
import {PoolModifyLiquidityTest} from "v4-core/src/test/PoolModifyLiquidityTest.sol";
import {MockToken} from "../src/mocks/MockToken.sol";
import {FixedFeeHook} from "../src/gate/FixedFeeHook.sol";

/// @notice Phase 0 gate: dynamic-fee pool + fixed override hook + one swap on Base Sepolia.
contract Gate is Script {
    // Official v4 PoolManager on Base Sepolia (developers.uniswap.org/deployments.json).
    IPoolManager constant MANAGER = IPoolManager(0x05E73354cFDd6745C338b50BcFDfA3Aa6fA03408);
    address constant CREATE2_DEPLOYER = 0x4e59b44847b379578588920cA78FbF26c0B4956C;

    function run() external {
        require(block.chainid == 84532, "not Base Sepolia");
        // The gate hook only implements beforeSwap.
        (bytes32 salt, address expected) = _mine(
            uint160(Hooks.BEFORE_SWAP_FLAG),
            abi.encodePacked(type(FixedFeeHook).creationCode, abi.encode(MANAGER))
        );

        vm.startBroadcast();
        // Call the deterministic deployer directly (calldata = salt ++ initCode).
        (bool ok,) = CREATE2_DEPLOYER.call(
            abi.encodePacked(salt, type(FixedFeeHook).creationCode, abi.encode(MANAGER))
        );
        require(ok && expected.code.length > 0, "CREATE2 deploy failed");
        FixedFeeHook hook = FixedFeeHook(expected);

        PoolSwapTest swapRouter = new PoolSwapTest(MANAGER);
        PoolModifyLiquidityTest liqRouter = new PoolModifyLiquidityTest(MANAGER);
        MockToken a = new MockToken("Mock Gate A", "mGA", 18, msg.sender, 1e30);
        MockToken b = new MockToken("Mock Gate B", "mGB", 18, msg.sender, 1e30);
        (MockToken t0, MockToken t1) = address(a) < address(b) ? (a, b) : (b, a);
        t0.approve(address(swapRouter), type(uint256).max);
        t1.approve(address(swapRouter), type(uint256).max);
        t0.approve(address(liqRouter), type(uint256).max);
        t1.approve(address(liqRouter), type(uint256).max);

        PoolKey memory key = PoolKey({
            currency0: Currency.wrap(address(t0)),
            currency1: Currency.wrap(address(t1)),
            fee: LPFeeLibrary.DYNAMIC_FEE_FLAG,
            tickSpacing: 60,
            hooks: IHooks(address(hook))
        });
        MANAGER.initialize(key, uint160(1 << 96)); // price 1:1
        liqRouter.modifyLiquidity(key, ModifyLiquidityParams(-600, 600, 1e21, bytes32(0)), "");

        vm.recordLogs();
        swapRouter.swap(
            key,
            SwapParams({zeroForOne: true, amountSpecified: -1e18, sqrtPriceLimitX96: TickMath.MIN_SQRT_PRICE + 1}),
            PoolSwapTest.TestSettings({takeClaims: false, settleUsingBurn: false}),
            ""
        );
        Vm.Log[] memory logs = vm.getRecordedLogs();
        vm.stopBroadcast();

        uint24 charged;
        for (uint256 i; i < logs.length; i++) {
            if (logs[i].topics[0] == IPoolManager.Swap.selector) {
                (,,,,, charged) = abi.decode(logs[i].data, (int128, int128, uint160, uint128, int24, uint24));
            }
        }
        console.log("hook", address(hook));
        console.log("fee in Swap event (pips)", charged);
        require(charged == hook.FEE(), "override fee NOT applied");
    }

    function _mine(uint160 flags, bytes memory initCode) internal view returns (bytes32, address) {
        bytes32 codeHash = keccak256(initCode);
        for (uint256 i; i < 200_000; i++) {
            address addr = vm.computeCreate2Address(bytes32(i), codeHash, CREATE2_DEPLOYER);
            if (uint160(addr) & Hooks.ALL_HOOK_MASK == flags && addr.code.length == 0) return (bytes32(i), addr);
        }
        revert("no salt found");
    }
}
