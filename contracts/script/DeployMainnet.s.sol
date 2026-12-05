// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {IPoolManager} from "v4-core/src/interfaces/IPoolManager.sol";
import {Hooks} from "v4-core/src/libraries/Hooks.sol";
import {CanaryFeed} from "../src/CanaryFeed.sol";
import {QuantumCanaryHook} from "../src/QuantumCanaryHook.sol";

/// @notice Base mainnet: deploys ONLY CanaryFeed and QuantumCanaryHook. No tokens, pool, liquidity
/// or routers. EXPERIMENTAL AND UNAUDITED.
contract DeployMainnet is Script {
    // Official v4 PoolManager on Base (developers.uniswap.org/deployments.json, v4-poolmanager-base).
    IPoolManager constant MANAGER = IPoolManager(0x498581fF718922c3f8e6A244956aF099B2652b2b);
    address constant CREATE2_DEPLOYER = 0x4e59b44847b379578588920cA78FbF26c0B4956C;
    // A key used for mainnet only, distinct from the testnet publisher.
    address constant PUBLISHER = 0xF01953C4D3FbB07E82B5298573ddF1A77F5F01DD;
    uint24 constant MAX_FEE = 10_000;

    function run() external {
        require(block.chainid == 8453, "not Base mainnet");
        require(address(MANAGER).code.length > 0, "no PoolManager");
        vm.startBroadcast();

        CanaryFeed feed = new CanaryFeed(PUBLISHER);
        bytes memory initCode =
            abi.encodePacked(type(QuantumCanaryHook).creationCode, abi.encode(MANAGER, address(feed), MAX_FEE));
        (bytes32 salt, address hook) = _mine(initCode);
        (bool ok,) = CREATE2_DEPLOYER.call(abi.encodePacked(salt, initCode));
        require(ok && hook.code.length > 0, "CREATE2 deploy failed");

        vm.stopBroadcast();
        console.log("CanaryFeed", address(feed));
        console.log("QuantumCanaryHook", hook);
    }

    function _mine(bytes memory initCode) internal view returns (bytes32, address) {
        bytes32 codeHash = keccak256(initCode);
        uint160 flags = Hooks.AFTER_INITIALIZE_FLAG | Hooks.BEFORE_SWAP_FLAG;
        for (uint256 i; i < 500_000; i++) {
            address addr = vm.computeCreate2Address(bytes32(i), codeHash, CREATE2_DEPLOYER);
            if (uint160(addr) & Hooks.ALL_HOOK_MASK == flags && addr.code.length == 0) return (bytes32(i), addr);
        }
        revert("no salt found");
    }
}
