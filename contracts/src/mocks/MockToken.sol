// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {ERC20} from "solmate/src/tokens/ERC20.sol";

/// @notice Testnet MOCK token. Not BTC, not USDC. The whole supply goes to the recipient.
contract MockToken is ERC20 {
    constructor(string memory name_, string memory symbol_, uint8 decimals_, address to, uint256 supply)
        ERC20(name_, symbol_, decimals_)
    {
        _mint(to, supply);
    }
}
