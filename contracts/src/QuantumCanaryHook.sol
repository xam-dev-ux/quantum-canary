// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IPoolManager} from "v4-core/src/interfaces/IPoolManager.sol";
import {PoolKey} from "v4-core/src/types/PoolKey.sol";
import {SwapParams} from "v4-core/src/types/PoolOperation.sol";
import {BeforeSwapDelta, BeforeSwapDeltaLibrary} from "v4-core/src/types/BeforeSwapDelta.sol";
import {LPFeeLibrary} from "v4-core/src/libraries/LPFeeLibrary.sol";
import {CanaryFeed} from "./CanaryFeed.sol";

/// @title QuantumCanaryHook
/// @notice Uniswap v4 hook that sets each swap's LP fee from the CanaryFeed risk level.
/// @dev Needs only the afterInitialize and beforeSwap permissions.
///  - The fee peaks when a reading is published and decays linearly to BASE_FEE at expiry.
///  - The fee never exceeds MAX_FEE, whatever the feed returns.
///  - If the feed reverts or returns nonsense, BASE_FEE applies. The feed cannot brick the pool.
contract QuantumCanaryHook {
    using LPFeeLibrary for uint24;

    // Fees in pips: 1_000_000 = 100%.
    uint24 public constant BASE_FEE = 500; // 0.05%
    uint24 public constant NOTICE_FEE = 1_500; // 0.15%
    uint24 public constant ELEVATED_FEE = 5_000; // 0.5%
    uint24 public constant ALERT_FEE = 10_000; // 1%

    uint256 private constant FEED_GAS = 50_000;

    IPoolManager public immutable poolManager;
    address public immutable feed;
    uint24 public immutable MAX_FEE;

    error NotPoolManager();
    error PoolNotDynamicFee();
    error BadMaxFee();

    constructor(IPoolManager poolManager_, address feed_, uint24 maxFee_) {
        if (maxFee_ < BASE_FEE || maxFee_ > LPFeeLibrary.MAX_LP_FEE) revert BadMaxFee();
        poolManager = poolManager_;
        feed = feed_;
        MAX_FEE = maxFee_;
    }

    modifier onlyPoolManager() {
        if (msg.sender != address(poolManager)) revert NotPoolManager();
        _;
    }

    function afterInitialize(address, PoolKey calldata key, uint160, int24)
        external
        view
        onlyPoolManager
        returns (bytes4)
    {
        if (!key.fee.isDynamicFee()) revert PoolNotDynamicFee();
        return this.afterInitialize.selector;
    }

    function beforeSwap(address, PoolKey calldata, SwapParams calldata, bytes calldata)
        external
        view
        onlyPoolManager
        returns (bytes4, BeforeSwapDelta, uint24)
    {
        return (
            this.beforeSwap.selector,
            BeforeSwapDeltaLibrary.ZERO_DELTA,
            currentFee() | LPFeeLibrary.OVERRIDE_FEE_FLAG
        );
    }

    /// @notice The fee a swap would pay in this block, in pips.
    function currentFee() public view returns (uint24) {
        // A raw staticcall, not try/catch: try/catch would not survive undecodable return data.
        // Only the six words of a Reading are copied, so oversized return data costs nothing.
        bytes memory data = abi.encodeCall(CanaryFeed.current, ());
        uint256[6] memory word;
        address target = feed;
        bool ok;
        uint256 size;
        assembly ("memory-safe") {
            ok := staticcall(FEED_GAS, target, add(data, 32), mload(data), word, 192)
            size := returndatasize()
        }
        if (!ok || size < 192) return BASE_FEE;

        uint256 level = word[0];
        uint256 publishedAt = word[2];
        uint256 expiresAt = word[3];
        if (
            level == 0 || level > 3 || expiresAt > type(uint64).max || publishedAt > block.timestamp
                || block.timestamp >= expiresAt
        ) return BASE_FEE;

        uint256 peak = level == 1 ? NOTICE_FEE : level == 2 ? ELEVATED_FEE : ALERT_FEE;
        // publishedAt <= now < expiresAt, so neither subtraction can underflow.
        uint256 fee = BASE_FEE + (peak - BASE_FEE) * (expiresAt - block.timestamp) / (expiresAt - publishedAt);
        return fee > MAX_FEE ? MAX_FEE : uint24(fee);
    }
}
