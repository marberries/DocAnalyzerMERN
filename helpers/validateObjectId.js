const HEX24=/^[0-9a-fA-F]{24}$/;exports.isValidObjectId=id=>typeof id==="string"&&HEX24.test(id.trim());
