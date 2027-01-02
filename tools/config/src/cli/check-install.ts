#!/usr/bin/env node
// Entry point of the `softure-check-install` bin; the behaviour is in check-install-command.ts.
import { runCheckInstall } from "./check-install-command.js";

process.exitCode = runCheckInstall(process.argv.slice(2), { cwd: process.cwd() });
