"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const app_1 = __importDefault(require("./app"));
const env_1 = require("./config/env");
const prisma_1 = require("./config/prisma");
const bootstrap_1 = require("./config/bootstrap");
async function start() {
    try {
        await prisma_1.prisma.$connect();
        await (0, bootstrap_1.ensureProductionBootstrap)();
        app_1.default.listen(env_1.env.port, () => {
            console.log(`Omniverse Logix API running on http://localhost:${env_1.env.port}`);
        });
    }
    catch (err) {
        console.error('Failed to start server:', err);
        process.exit(1);
    }
}
start();
