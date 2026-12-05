// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test, Vm} from "forge-std/Test.sol";
import {PoolManager} from "v4-core/src/PoolManager.sol";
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
import {CanaryFeed} from "../src/CanaryFeed.sol";
import {QuantumCanaryHook} from "../src/QuantumCanaryHook.sol";
import {MockToken} from "../src/mocks/MockToken.sol";

contract QuantumCanaryTest is Test {
    PoolManager manager;
    PoolSwapTest swapRouter;
    PoolModifyLiquidityTest liqRouter;
    CanaryFeed feed;
    QuantumCanaryHook hook;
    PoolKey key;

    address publisher = makeAddr("publisher");
    uint64 constant TTL = 1 hours;
    uint160 constant FLAGS = Hooks.AFTER_INITIALIZE_FLAG | Hooks.BEFORE_SWAP_FLAG;

    function setUp() public {
        vm.warp(1_000_000);
        manager = new PoolManager(address(this));
        swapRouter = new PoolSwapTest(manager);
        liqRouter = new PoolModifyLiquidityTest(manager);
        feed = new CanaryFeed(publisher);

        address hookAddr = address((uint160(0xCAFE) << 144) | FLAGS);
        deployCodeTo("QuantumCanaryHook.sol", abi.encode(manager, address(feed), uint24(10_000)), hookAddr);
        hook = QuantumCanaryHook(hookAddr);

        MockToken a = new MockToken("Mock A", "mA", 18, address(this), 1e30);
        MockToken b = new MockToken("Mock B", "mB", 18, address(this), 1e30);
        (MockToken t0, MockToken t1) = address(a) < address(b) ? (a, b) : (b, a);
        t0.approve(address(swapRouter), type(uint256).max);
        t1.approve(address(swapRouter), type(uint256).max);
        t0.approve(address(liqRouter), type(uint256).max);
        t1.approve(address(liqRouter), type(uint256).max);

        key = PoolKey(
            Currency.wrap(address(t0)),
            Currency.wrap(address(t1)),
            LPFeeLibrary.DYNAMIC_FEE_FLAG,
            60,
            IHooks(hookAddr)
        );
        manager.initialize(key, uint160(1 << 96));
        liqRouter.modifyLiquidity(key, ModifyLiquidityParams(-600, 600, 1e21, bytes32(0)), "");
    }

    function _publish(CanaryFeed.Level level) internal {
        vm.prank(publisher);
        feed.publish(level, 8_000, TTL, keccak256("tx"), 50e8, "test");
    }

    function _swapFee() internal returns (uint24 fee) {
        vm.recordLogs();
        swapRouter.swap(
            key,
            SwapParams(true, -1e15, TickMath.MIN_SQRT_PRICE + 1),
            PoolSwapTest.TestSettings(false, false),
            ""
        );
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i; i < logs.length; i++) {
            if (logs[i].topics[0] == IPoolManager.Swap.selector) {
                (,,,,, fee) = abi.decode(logs[i].data, (int128, int128, uint160, uint128, int24, uint24));
                return fee;
            }
        }
        revert("no Swap event");
    }

    // --- fee schedule ---

    function test_baseFeeWhenNoReading() public view {
        assertEq(hook.currentFee(), 500);
    }

    function test_baseFeeForCalmReading() public {
        _publish(CanaryFeed.Level.CALM);
        assertEq(hook.currentFee(), 500);
    }

    function _checkDecay(CanaryFeed.Level level, uint24 peak) internal {
        _publish(level);
        uint256 start = block.timestamp;
        assertEq(hook.currentFee(), peak);
        vm.warp(start + TTL / 2);
        assertEq(hook.currentFee(), 500 + (peak - 500) / 2);
        vm.warp(start + TTL);
        assertEq(hook.currentFee(), 500);
    }

    function test_noticeDecay() public {
        _checkDecay(CanaryFeed.Level.NOTICE, 1_500);
    }

    function test_elevatedDecay() public {
        _checkDecay(CanaryFeed.Level.ELEVATED, 5_000);
    }

    function test_alertDecay() public {
        _checkDecay(CanaryFeed.Level.ALERT, 10_000);
    }

    // --- adversarial and failing feeds ---

    function _mockFeed(uint256 level, uint256 publishedAt, uint256 expiresAt) internal {
        vm.mockCall(
            address(feed),
            abi.encodeCall(CanaryFeed.current, ()),
            abi.encode(level, uint256(0), publishedAt, expiresAt, uint256(0), uint256(0))
        );
    }

    function testFuzz_feeStaysWithinBounds(uint256 level, uint256 publishedAt, uint256 expiresAt) public {
        _mockFeed(level, publishedAt, expiresAt);
        uint24 fee = hook.currentFee();
        assertGe(fee, 500);
        assertLe(fee, hook.MAX_FEE());
    }

    function test_maxFeeCapsTheSchedule() public {
        address capped = address((uint160(0xBEEF) << 144) | FLAGS);
        deployCodeTo("QuantumCanaryHook.sol", abi.encode(manager, address(feed), uint24(2_000)), capped);
        _publish(CanaryFeed.Level.ALERT);
        assertEq(QuantumCanaryHook(capped).currentFee(), 2_000);
    }

    function test_invalidLevelFallsBackToBase() public {
        _mockFeed(200, block.timestamp, block.timestamp + 1 hours);
        assertEq(_swapFee(), 500);
    }

    function test_revertingFeedFallsBackAndPoolStillSwaps() public {
        _publish(CanaryFeed.Level.ALERT);
        vm.mockCallRevert(address(feed), abi.encodeCall(CanaryFeed.current, ()), "boom");
        assertEq(_swapFee(), 500);
    }

    function test_shortReturnDataFallsBack() public {
        vm.mockCall(address(feed), abi.encodeCall(CanaryFeed.current, ()), hex"01");
        assertEq(_swapFee(), 500);
    }

    function test_feedWithoutCodeFallsBack() public {
        vm.etch(address(feed), "");
        assertEq(_swapFee(), 500);
    }

    // --- end to end ---

    function test_swapIsChargedTheFeedFee() public {
        assertEq(_swapFee(), 500);
        _publish(CanaryFeed.Level.ALERT);
        assertEq(_swapFee(), 10_000);
        vm.warp(block.timestamp + TTL);
        assertEq(_swapFee(), 500);
    }

    // --- hook guards ---

    function test_rejectsStaticFeePool() public {
        PoolKey memory staticKey = key;
        staticKey.fee = 500;
        vm.expectRevert();
        manager.initialize(staticKey, uint160(1 << 96));
    }

    function test_callbacksOnlyFromPoolManager() public {
        vm.expectRevert(QuantumCanaryHook.NotPoolManager.selector);
        hook.beforeSwap(address(this), key, SwapParams(true, -1, 0), "");
    }

    // --- feed rules ---

    function test_feedRejectsNonPublisher() public {
        vm.expectRevert(CanaryFeed.NotPublisher.selector);
        feed.publish(CanaryFeed.Level.ALERT, 1, TTL, bytes32(0), 0, "");
    }

    function test_feedRejectsLongOrZeroTtl() public {
        uint64 tooLong = feed.MAX_TTL() + 1;
        vm.startPrank(publisher);
        vm.expectRevert(CanaryFeed.BadTtl.selector);
        feed.publish(CanaryFeed.Level.ALERT, 1, tooLong, bytes32(0), 0, "");
        vm.expectRevert(CanaryFeed.BadTtl.selector);
        feed.publish(CanaryFeed.Level.ALERT, 1, 0, bytes32(0), 0, "");
        vm.stopPrank();
    }

    function test_feedRejectsBadConfidence() public {
        vm.prank(publisher);
        vm.expectRevert(CanaryFeed.BadConfidence.selector);
        feed.publish(CanaryFeed.Level.ALERT, 10_001, TTL, bytes32(0), 0, "");
    }

    function test_readingExpiresToCalm() public {
        _publish(CanaryFeed.Level.ALERT);
        vm.warp(block.timestamp + TTL);
        assertEq(uint8(feed.current().level), uint8(CanaryFeed.Level.CALM));
        assertEq(feed.current().expiresAt, 0);
    }

    function test_onlyOwnerSetsPublisher() public {
        vm.prank(publisher);
        vm.expectRevert(CanaryFeed.NotOwner.selector);
        feed.setPublisher(publisher);
        feed.setPublisher(address(this));
        assertEq(feed.publisher(), address(this));
    }
}
