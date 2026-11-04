export const CLA_KADENA: number = 0x00;

export const INS_GET_VERSION: number = 0x00;
export const INS_PROMPT_PUBLIC_KEY: number = 0x01; // verifyAddress / prompt
export const INS_GET_PUBLIC_KEY: number = 0x02; // getPublicKey (silent)
export const INS_SIGN_TX: number = 0x03; // signTransaction (raw pact string)
export const INS_SIGN_HASH: number = 0x04; // signHash (32-byte hash)
export const INS_SIGN_TRANSFER_TX: number = 0x10; // signTransfer (structured transfer)
export const INS_SIGN_TRANSFER_CREATE_TX: number = 0x11; // signTransferCreate (structured transfer-create)
export const INS_SIGN_TRANSFER_CROSSCHAIN_TX: number = 0x12; // signTransferCrossChain (structured cross-chain transfer)

export const P1_FIRST_CHUNK: number = 0x00;
export const P1_INTERMEDIATE_CHUNK: number = 0x00;
export const P1_LAST_CHUNK: number = 0x80;

export const MAX_APDU_PAYLOAD_SIZE: number = 230;

export const SW_OK: number = 0x9000;
export const SW_USER_REJECTED: number = 0x6985;
export const SW_DATA_INVALID: number = 0x6984;
export const SW_BAD_PARAM: number = 0x6a80;
export const SW_CONDITIONS_NOT_SATISFIED: number = 0x6982;
export const SW_DEVICE_LOCKED: number = 0x5515;
export const SW_WRONG_LENGTH: number = 0x6700;
export const SW_WRONG_P1P2: number = 0x6b00;
export const SW_INS_NOT_SUPPORTED: number = 0x6d00;
export const SW_CLA_NOT_SUPPORTED: number = 0x6e00;
