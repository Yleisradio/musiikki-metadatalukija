import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { decode } from "@jridgewell/sourcemap-codec";
import { restoreSourceMaps } from "../scripts/restore-dependency-source-maps.cjs";
import entries from "../source-maps/dependencies.json";
import { required } from "./testUtils/assertions";

test("restores maps only when all installed files match their checksums", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "metadata-maps-"));
    const nodeModules = path.join(root, "node_modules");
    const packageDir = path.join(nodeModules, "example");
    const javascript = path.join(packageDir, "index.js");
    const mapFile = `${javascript}.map`;
    fs.mkdirSync(packageDir, { recursive: true });

    try {
        const content = "original";
        const sha256 = crypto.createHash("sha256").update(content).digest("hex");
        const map = { version: 3, sources: ["index.ts"], sourcesContent: ["source"], mappings: "" };
        fs.writeFileSync(javascript, content);
        restoreSourceMaps(root, [{ file: "example/index.js", sha256, map }]);
        expect(JSON.parse(fs.readFileSync(mapFile, "utf8"))).toEqual(map);

        fs.writeFileSync(javascript, "changed");
        fs.writeFileSync(mapFile, "unchanged");
        expect(() => restoreSourceMaps(root, [{ file: "example/index.js", sha256, map }]))
            .toThrow("does not match the installed dependency");
        expect(fs.readFileSync(mapFile, "utf8")).toBe("unchanged");
    } finally {
        if (fs.existsSync(mapFile)) fs.unlinkSync(mapFile);
        if (fs.existsSync(javascript)) fs.unlinkSync(javascript);
        fs.rmdirSync(packageDir);
        fs.rmdirSync(nodeModules);
        fs.rmdirSync(root);
    }
});

test("bundled maps match the installed files and include their TypeScript sources", () => {
    expect(entries).toHaveLength(21);
    for (const { file, sha256, map } of entries) {
        const javascript = fs.readFileSync(path.join(__dirname, "../node_modules", file));
        expect(crypto.createHash("sha256").update(javascript).digest("hex")).toBe(sha256);
        expect(map.sources).toHaveLength(1);
        expect(map.sources[0]).toMatch(/\.ts$/);
        expect(map.sourcesContent[0]).toBeTruthy();
    }
});

test("the reordered static initializer maps to its original source line", () => {
    const entry = required(entries.find(({ file }) => file === "music-metadata/lib/common/GenericTagMapper.js"));
    const javascript = fs.readFileSync(path.join(__dirname, "../node_modules", entry.file), "utf8");
    const generatedLine = javascript.split("\n").findIndex((line) => line === "CommonTagMapper.maxRatingScore = 1;");
    const sourceLine = entry.map.sourcesContent[0].split("\n")
        .findIndex((line) => line.includes("public static maxRatingScore = 1;"));
    expect(decode(entry.map.mappings)[generatedLine][0][2]).toBe(sourceLine);
});
