export class SettleError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.name = "SettleError";
        this.code = code;
    }
}
