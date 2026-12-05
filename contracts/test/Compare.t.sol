// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test, console} from "forge-std/Test.sol";
import {FixedPointMathLib} from "solmate/src/utils/FixedPointMathLib.sol";
import {PoolManager} from "v4-core/src/PoolManager.sol";
import {IHooks} from "v4-core/src/interfaces/IHooks.sol";
import {Hooks} from "v4-core/src/libraries/Hooks.sol";
import {LPFeeLibrary} from "v4-core/src/libraries/LPFeeLibrary.sol";
import {StateLibrary} from "v4-core/src/libraries/StateLibrary.sol";
import {PoolKey} from "v4-core/src/types/PoolKey.sol";
import {Currency} from "v4-core/src/types/Currency.sol";
import {ModifyLiquidityParams, SwapParams} from "v4-core/src/types/PoolOperation.sol";
import {PoolSwapTest} from "v4-core/src/test/PoolSwapTest.sol";
import {PoolModifyLiquidityTest} from "v4-core/src/test/PoolModifyLiquidityTest.sol";
import {CanaryFeed} from "../src/CanaryFeed.sol";
import {QuantumCanaryHook} from "../src/QuantumCanaryHook.sol";
import {MockToken} from "../src/mocks/MockToken.sol";

/// @notice A SCRIPTED SCENARIO, not a backtest. Two pools with identical liquidity (hook vs static
/// 0.05%) take the same informed sale, the same reference price drop and the same arbitrage.
/// token0 plays BTC and token1 plays USDC; the reference price starts at 1.
contract CompareTest is Test {
    using StateLibrary for PoolManager;

    int256 constant LIQUIDITY = 1_000_000e18; // about 1M of each token, full range
    uint256 constant POOL_USD = 10_000_000; // the table scales results to a pool of this size

    PoolManager manager;
    PoolSwapTest swapRouter;
    PoolModifyLiquidityTest liqRouter;
    CanaryFeed feed;
    QuantumCanaryHook hook;
    MockToken t0;
    MockToken t1;

    function setUp() public {
        vm.warp(1_000_000);
        manager = new PoolManager(address(this));
        swapRouter = new PoolSwapTest(manager);
        liqRouter = new PoolModifyLiquidityTest(manager);
        feed = new CanaryFeed(address(this));
        address hookAddr = address((uint160(0xCAFE) << 144) | Hooks.AFTER_INITIALIZE_FLAG | Hooks.BEFORE_SWAP_FLAG);
        deployCodeTo("QuantumCanaryHook.sol", abi.encode(manager, address(feed), uint24(10_000)), hookAddr);
        hook = QuantumCanaryHook(hookAddr);

        MockToken a = new MockToken("Mock A", "mA", 18, address(this), 1e36);
        MockToken b = new MockToken("Mock B", "mB", 18, address(this), 1e36);
        (t0, t1) = address(a) < address(b) ? (a, b) : (b, a);
        t0.approve(address(swapRouter), type(uint256).max);
        t1.approve(address(swapRouter), type(uint256).max);
        t0.approve(address(liqRouter), type(uint256).max);
        t1.approve(address(liqRouter), type(uint256).max);
    }

    /// @return lpMinusHold LP position minus holding the deposit, at the final reference price,
    /// scaled to a POOL_USD pool.
    function _run(bool hooked, CanaryFeed.Level level, uint256 dropBps, uint256 sellBps)
        internal
        returns (int256 lpMinusHold, uint24 fee)
    {
        PoolKey memory key = PoolKey(
            Currency.wrap(address(t0)),
            Currency.wrap(address(t1)),
            hooked ? LPFeeLibrary.DYNAMIC_FEE_FLAG : 500,
            60,
            IHooks(hooked ? address(hook) : address(0))
        );
        manager.initialize(key, uint160(1 << 96));

        (uint256 b0, uint256 b1) = (t0.balanceOf(address(this)), t1.balanceOf(address(this)));
        liqRouter.modifyLiquidity(key, ModifyLiquidityParams(-887_220, 887_220, LIQUIDITY, bytes32(0)), "");
        uint256 in0 = b0 - t0.balanceOf(address(this));
        uint256 in1 = b1 - t1.balanceOf(address(this));

        // 1. The canary reading is published.
        feed.publish(level, 5_000, 1 hours, bytes32(0), 0, "scenario");
        fee = hooked ? hook.currentFee() : 500;

        // 2. The informed seller sells before the reference price moves.
        _swap(key, true, -int256(in0 * sellBps / 10_000), 4295128740);

        // 3. The reference drops; an arbitrageur trades until no profit is left after the fee.
        uint256 refWad = 1e18 * (10_000 - dropBps) / 10_000;
        (uint160 sqrtNow,,,) = manager.getSlot0(key.toId());
        uint160 upper = _sqrtPrice(refWad * 1e6 / (1e6 - fee));
        uint160 lower = _sqrtPrice(refWad * (1e6 - fee) / 1e6);
        if (sqrtNow > upper) _swap(key, true, -1e30, upper);
        else if (sqrtNow < lower) _swap(key, false, -1e30, lower);

        (b0, b1) = (t0.balanceOf(address(this)), t1.balanceOf(address(this)));
        liqRouter.modifyLiquidity(key, ModifyLiquidityParams(-887_220, 887_220, -LIQUIDITY, bytes32(0)), "");
        uint256 lp = (t0.balanceOf(address(this)) - b0) * refWad / 1e18 + (t1.balanceOf(address(this)) - b1);
        uint256 hold = in0 * refWad / 1e18 + in1;
        lpMinusHold = (int256(lp) - int256(hold)) * int256(POOL_USD) / int256(in0 + in1);
    }

    function _swap(PoolKey memory key, bool zeroForOne, int256 amount, uint160 limit) internal {
        swapRouter.swap(key, SwapParams(zeroForOne, amount, limit), PoolSwapTest.TestSettings(false, false), "");
    }

    function _sqrtPrice(uint256 priceWad) internal pure returns (uint160) {
        return uint160((FixedPointMathLib.sqrt(priceWad) << 96) / 1e9);
    }

    function test_compare() public {
        string[2] memory names = ["migration (NOTICE)", "attack-like (ALERT)"];
        CanaryFeed.Level[2] memory levels = [CanaryFeed.Level.NOTICE, CanaryFeed.Level.ALERT];
        uint256[3] memory drops = [uint256(0), 200, 500];
        uint256 sellBps = 200; // informed sale: 2% of the pool's BTC side

        string memory rows = "";
        for (uint256 d; d < drops.length; d++) {
            for (uint256 i; i < 2; i++) {
                uint256 snap = vm.snapshotState();
                (int256 without,) = _run(false, levels[i], drops[d], sellBps);
                vm.revertToState(snap);
                snap = vm.snapshotState();
                (int256 withHook, uint24 fee) = _run(true, levels[i], drops[d], sellBps);
                vm.revertToState(snap);

                string memory row = string.concat(
                    '{"reading":"', names[i], '","dropBps":', vm.toString(drops[d]),
                    ',"hookFeePips":', vm.toString(uint256(fee)),
                    ',"lpMinusHoldNoHookUsd":', vm.toString(without),
                    ',"lpMinusHoldHookUsd":', vm.toString(withHook), "}"
                );
                console.log(row);
                rows = string.concat(rows, bytes(rows).length == 0 ? "\n    " : ",\n    ", row);
                assertGe(withHook, without);
            }
        }
        vm.writeFile(
            "data/comparison.json",
            string.concat(
                '{\n  "kind": "scripted scenario, not a backtest",\n  "poolUsd": 10000000,\n  "informedSaleBpsOfPool": ',
                vm.toString(sellBps), ',\n  "rows": [', rows, "\n  ]\n}\n"
            )
        );
    }
}
