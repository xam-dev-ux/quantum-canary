// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {Vm} from "forge-std/Vm.sol";
import {IPoolManager} from "v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "v4-core/src/interfaces/IHooks.sol";
import {LPFeeLibrary} from "v4-core/src/libraries/LPFeeLibrary.sol";
import {TickMath} from "v4-core/src/libraries/TickMath.sol";
import {PoolKey} from "v4-core/src/types/PoolKey.sol";
import {Currency} from "v4-core/src/types/Currency.sol";
import {SwapParams} from "v4-core/src/types/PoolOperation.sol";
import {PoolSwapTest} from "v4-core/src/test/PoolSwapTest.sol";
import {QuantumCanaryHook} from "../src/QuantumCanaryHook.sol";

/// @notice Sells 0.1 mBTC into the demo pool and prints the fee the swap paid.
contract DemoSwap is Script {
    function run() external {
        require(block.chainid == 84532, "not Base Sepolia");
        string memory json = vm.readFile("data/deployments.json");
        address hook = vm.parseJsonAddress(json, ".hook");
        address btc = vm.parseJsonAddress(json, ".mBTC");
        address usdc = vm.parseJsonAddress(json, ".mUSDC");
        PoolSwapTest router = PoolSwapTest(vm.parseJsonAddress(json, ".poolSwapTest"));

        bool btcIs0 = btc < usdc;
        PoolKey memory key = PoolKey(
            Currency.wrap(btcIs0 ? btc : usdc),
            Currency.wrap(btcIs0 ? usdc : btc),
            LPFeeLibrary.DYNAMIC_FEE_FLAG,
            60,
            IHooks(hook)
        );
        console.log("hook fee before swap (pips)", QuantumCanaryHook(hook).currentFee());

        vm.recordLogs();
        vm.startBroadcast();
        router.swap(
            key,
            SwapParams(btcIs0, -0.1e8, btcIs0 ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1),
            PoolSwapTest.TestSettings(false, false),
            ""
        );
        vm.stopBroadcast();

        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i; i < logs.length; i++) {
            if (logs[i].topics[0] == IPoolManager.Swap.selector) {
                (,,,,, uint24 fee) = abi.decode(logs[i].data, (int128, int128, uint160, uint128, int24, uint24));
                console.log("fee paid in Swap event (pips)", fee);
            }
        }
    }
}
