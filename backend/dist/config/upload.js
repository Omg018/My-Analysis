"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.upload = void 0;
const multer_1 = __importDefault(require("multer"));
const fs_1 = __importDefault(require("fs"));
const env_1 = require("./env");
if (!fs_1.default.existsSync(env_1.env.uploadDir)) {
    fs_1.default.mkdirSync(env_1.env.uploadDir, { recursive: true });
}
if (!fs_1.default.existsSync(env_1.env.backupDir)) {
    fs_1.default.mkdirSync(env_1.env.backupDir, { recursive: true });
}
const storage = multer_1.default.diskStorage({
    destination: (_req, _file, cb) => {
        cb(null, env_1.env.uploadDir);
    },
    filename: (_req, file, cb) => {
        const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
        cb(null, `${Date.now()}-${safeName}`);
    },
});
exports.upload = (0, multer_1.default)({
    storage,
    limits: { fileSize: 15 * 1024 * 1024 },
});
