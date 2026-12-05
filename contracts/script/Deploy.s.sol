// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {FixedPointMathLib} from "solmate/src/utils/FixedPointMathLib.sol";
import {IPoolManager} from "v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "v4-core/src/interfaces/IHooks.sol";
import {Hooks} from "v4-core/src/libraries/Hooks.sol";
import {LPFeeLibrary} from "v4-core/src/libraries/LPFeeLibrary.sol";
import {PoolKey} from "v4-core/src/types/PoolKey.sol";
import {Currency} from "v4-core/src/types/Currency.sol";
import {ModifyLiquidityParams} from "v4-core/src/types/PoolOperation.sol";
import {PoolSwapTest} from "v4-core/src/test/PoolSwapTest.sol";
import {PoolModifyLiquidityTest} from "v4-core/src/test/PoolModifyLiquidityTest.sol";
import {CanaryFeed} from "../src/CanaryFeed.sol";
import {QuantumCanaryHook} from "../src/QuantumCanaryHook.sol";
import {MockToken} from "../src/mocks/MockToken.sol";

/// @notice Deploys CanaryFeed, the hook, mock tokens, routers and one demo pool on Base Sepolia.
contract Deploy is Script {
    // Official v4 PoolManager on Base Sepolia (developers.uniswap.org/deployments.json).
    IPoolManager constant MANAGER = IPoolManager(0x05E73354cFDd6745C338b50BcFDfA3Aa6fA03408);
    address constant CREATE2_DEPLOYER = 0x4e59b44847b379578588920cA78FbF26c0B4956C;
    address constant PUBLISHER = 0xC117208da9007D784b36FA4CF6d05a57d94199ae;
    uint24 constant MAX_FEE = 10_000;

    function run() external {
        require(block.chainid == 84532, "not Base Sepolia");
        vm.startBroadcast();

        CanaryFeed feed = new CanaryFeed(PUBLISHER);
        QuantumCanaryHook hook = _deployHook(address(feed));

        PoolSwapTest swapRouter = new PoolSwapTest(MANAGER);
        PoolModifyLiquidityTest liqRouter = new PoolModifyLiquidityTest(MANAGER);
        MockToken btc = new MockToken("Mock BTC (testnet)", "mBTC", 8, msg.sender, 1_000_000e8);
        MockToken usdc = new MockToken("Mock USDC (testnet)", "mUSDC", 6, msg.sender, 100_000_000_000e6);
        btc.approve(address(swapRouter), type(uint256).max);
        usdc.approve(address(swapRouter), type(uint256).max);
        btc.approve(address(liqRouter), type(uint256).max);
        usdc.approve(address(liqRouter), type(uint256).max);

        // Demo reference price: 1 mBTC = 100,000 mUSDC (a round scenario number, not market data).
        bool btcIs0 = address(btc) < address(usdc);
        (uint256 amount0, uint256 amount1) = btcIs0 ? (uint256(1e8), uint256(100_000e6)) : (uint256(100_000e6), uint256(1e8));
        uint160 sqrtPriceX96 = uint160(FixedPointMathLib.sqrt((amount1 << 192) / amount0));

        PoolKey memory key = PoolKey({
            currency0: Currency.wrap(btcIs0 ? address(btc) : address(usdc)),
            currency1: Currency.wrap(btcIs0 ? address(usdc) : address(btc)),
            fee: LPFeeLibrary.DYNAMIC_FEE_FLAG,
            tickSpacing: 60,
            hooks: IHooks(address(hook))
        });
        MANAGER.initialize(key, sqrtPriceX96);
        // Full-range liquidity worth about 100 mBTC + 10,000,000 mUSDC.
        int256 liquidity = int256(FixedPointMathLib.sqrt(100e8 * 10_000_000e6));
        liqRouter.modifyLiquidity(key, ModifyLiquidityParams(-887_220, 887_220, liquidity, bytes32(0)), "");

        vm.stopBroadcast();

        console.log("CanaryFeed", address(feed));
        console.log("QuantumCanaryHook", address(hook));
        console.log("mBTC", address(btc));
        console.log("mUSDC", address(usdc));
        console.log("PoolSwapTest", address(swapRouter));
        console.log("PoolModifyLiquidityTest", address(liqRouter));
    }

    /// @dev Mines a salt whose CREATE2 address carries exactly the hook's permission bits.
    function _deployHook(address feed) internal returns (QuantumCanaryHook) {
        bytes memory initCode =
            abi.encodePacked(type(QuantumCanaryHook).creationCode, abi.encode(MANAGER, feed, MAX_FEE));
        bytes32 codeHash = keccak256(initCode);
        uint160 flags = Hooks.AFTER_INITIALIZE_FLAG | Hooks.BEFORE_SWAP_FLAG;
        for (uint256 i; i < 500_000; i++) {
            address addr = vm.computeCreate2Address(bytes32(i), codeHash, CREATE2_DEPLOYER);
            if (uint160(addr) & Hooks.ALL_HOOK_MASK == flags && addr.code.length == 0) {
                (bool ok,) = CREATE2_DEPLOYER.call(abi.encodePacked(bytes32(i), initCode));
                require(ok && addr.code.length > 0, "CREATE2 deploy failed");
                return QuantumCanaryHook(addr);
            }
        }
        revert("no salt found");
    }
}
