const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

function restoreSourceMaps(root, entries) {
    for (const { file, sha256 } of entries) {
        const javascript = path.join(root, "node_modules", file);
        const actual = crypto.createHash("sha256").update(fs.readFileSync(javascript)).digest("hex");
        if (actual !== sha256) {
            throw new Error(`Source map for ${file} does not match the installed dependency. Regenerate dependency source maps.`);
        }
    }
    for (const { file, map } of entries) {
        fs.writeFileSync(path.join(root, "node_modules", `${file}.map`), JSON.stringify(map));
    }
}

if (require.main === module) {
    const root = path.resolve(__dirname, "..");
    const entries = require(path.join(root, "source-maps", "dependencies.json"));
    restoreSourceMaps(root, entries);
    console.log(`Restored ${entries.length} dependency source maps.`);
}

module.exports = { restoreSourceMaps };
