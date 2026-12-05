// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/// @title CanaryFeed
/// @notice A bounded, public risk signal about movements of old Bitcoin coins.
/// @dev Design rules:
///  - Readings always expire (ttl <= MAX_TTL), so a silent or compromised agent cannot leave
///    consumers in ALERT forever.
///  - The publisher can only publish readings. It cannot touch pools, funds or fees.
///  - The plain-language verdict is emitted in the event, never stored.
///  - A reading is a heuristic classification with a stated confidence. It is not proof of anything,
///    and no level means that Bitcoin's cryptography has been broken.
contract CanaryFeed {
    enum Level {
        CALM,
        NOTICE,
        ELEVATED,
        ALERT
    }

    struct Reading {
        Level level;
        uint16 confidenceBps; // 0-10000
        uint64 publishedAt;
        uint64 expiresAt; // reading reverts to CALM after this
        bytes32 btcTxid; // the Bitcoin transaction that triggered it
        uint64 satsMoved;
    }

    uint64 public constant MAX_TTL = 2 hours;

    address public owner;
    address public publisher;
    Reading private _latest;

    event CanaryReading(
        Level indexed level,
        bytes32 indexed btcTxid,
        uint64 satsMoved,
        uint16 confidenceBps,
        uint64 expiresAt,
        string verdict
    );
    event PublisherChanged(address indexed previous, address indexed current);

    error NotOwner();
    error NotPublisher();
    error BadTtl();
    error BadConfidence();

    constructor(address publisher_) {
        owner = msg.sender;
        publisher = publisher_;
        emit PublisherChanged(address(0), publisher_);
    }

    function publish(
        Level level,
        uint16 confidenceBps,
        uint64 ttl,
        bytes32 btcTxid,
        uint64 satsMoved,
        string calldata verdict
    ) external {
        if (msg.sender != publisher) revert NotPublisher();
        if (ttl == 0 || ttl > MAX_TTL) revert BadTtl();
        if (confidenceBps > 10_000) revert BadConfidence();

        uint64 expiresAt = uint64(block.timestamp) + ttl;
        _latest = Reading(level, confidenceBps, uint64(block.timestamp), expiresAt, btcTxid, satsMoved);
        emit CanaryReading(level, btcTxid, satsMoved, confidenceBps, expiresAt, verdict);
    }

    /// @notice The active reading, or an all-zero CALM reading once it has expired.
    function current() external view returns (Reading memory reading) {
        if (block.timestamp < _latest.expiresAt) reading = _latest;
    }

    function setPublisher(address publisher_) external {
        if (msg.sender != owner) revert NotOwner();
        emit PublisherChanged(publisher, publisher_);
        publisher = publisher_;
    }
}
