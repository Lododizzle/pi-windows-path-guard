/**
 * pi-windows-path-guard
 * 
 * Pi extension that prevents Windows path mangling from Git Bash/MSYS paths.
 * 
 * Problem: Git Bash on Windows reports paths like /c/Users/DESKTOP/workspaces.
 * If these paths are passed to Windows-native Node-based read/write/edit tools,
 * Node.js can resolve them to C:\c\Users\DESKTOP\workspaces (mangled location).
 * 
 * This extension intercepts tool calls before execution and:
 * 1. Normalizes /c/... paths to C:\... 
 * 2. Blocks /mnt/c/... (WSL paths), C:\c\..., C:\mnt\c\...
 * 
 * @see https://github.com/sensei/pi-windows-path-guard
 */

import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";

// Tools that have a path parameter to guard
const GUARDED_TOOLS = ["read", "write", "edit", "grep", "find", "ls"];

// Error message for blocked paths
const BLOCK_MESSAGE = "Blocked Windows path dialect trap";

export default function (pi: ExtensionAPI) {
  // Only guard on Windows
  if (process.platform !== "win32") {
    return;
  }

  pi.on("tool_call", async (event, ctx) => {
    const { toolName, input } = event;

    // Only guard specific tools
    if (!GUARDED_TOOLS.includes(toolName)) {
      return;
    }

    // Guard the path field if it exists
    const pathValue = input.path;
    if (typeof pathValue !== "string" || !pathValue) {
      return;
    }

    const result = guardWindowsPath(pathValue);

    if (result.blocked) {
      ctx.ui.notify(`${BLOCK_MESSAGE}: ${pathValue}`, "error");
      return {
        block: true,
        reason: `${BLOCK_MESSAGE}: ${pathValue}. Use native Windows path C:\\Users\\... for Windows-native Pi file tools.`,
      };
    }

    if (result.normalized && result.newPath) {
      // Mutate the input in place
      input.path = result.newPath;
      ctx.ui.notify(`Normalized path: ${pathValue} → ${result.newPath}`, "info");
    }
  });
}

/**
 * Guard a Windows path and either normalize or block dangerous dialects.
 */
function guardWindowsPath(path: string): { blocked: boolean; normalized: boolean; newPath?: string } {
  // Check for blocked patterns first
  
  // Block WSL-style paths: /mnt/c/...
  if (path.match(/^\/mnt\/[a-zA-Z]\//i)) {
    return { blocked: true, normalized: false };
  }

  // Block already-mangled Git Bash paths: C:\c\...
  if (path.match(/^([A-Za-z]):\\c\\/i)) {
    return { blocked: true, normalized: false };
  }

  // Block already-mangled WSL paths: C:\mnt\c\...
  if (path.match(/^([A-Za-z]):\\mnt\\/i)) {
    return { blocked: true, normalized: false };
  }

  // Normalize Git Bash/MSYS paths: /c/Users/... -> C:\Users\...
  const msysMatch = path.match(/^\/([a-zA-Z])\/(.*)$/);
  if (msysMatch) {
    const driveLetter = msysMatch[1].toUpperCase();
    const restOfPath = msysMatch[2].replace(/\//g, "\\");
    const windowsPath = `${driveLetter}:\\${restOfPath}`;
    return { blocked: false, normalized: true, newPath: windowsPath };
  }

  // Path is already in correct Windows format or unknown format - let it pass
  return { blocked: false, normalized: false };
}