const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { decode, encode } = require("@jridgewell/sourcemap-codec");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const dependencies = [
    {
        name: "music-metadata",
        version: "7.14.0",
        commit: "279d755218aa7c76ca333df674f19c000ab7349b",
        repository: "Borewit/music-metadata"
    },
    {
        name: "readable-web-to-node-stream",
        version: "3.0.4",
        commit: "dcaea1e302f51bcb7d401fbd67374bb4c22bf788",
        repository: "Borewit/readable-web-to-node-stream"
    }
];

function javascriptFiles(directory) {
    return fs.readdirSync(directory, { withFileTypes: true })
        .flatMap((entry) => {
            const file = path.join(directory, entry.name);
            return entry.isDirectory() ? javascriptFiles(file) : entry.name.endsWith(".js") ? [file] : [];
        });
}

function matchPublishedOutput(generated, published, map, file) {
    if (generated.trimEnd() === published.trimEnd()) return;

    // This published file places the static initializer before the export.
    if (file !== "music-metadata/lib/common/GenericTagMapper.js") {
        throw new Error(`Generated JavaScript differs from ${file}`);
    }
    const lines = generated.trimEnd().split("\n");
    const mappings = decode(map.mappings);
    const index = lines.indexOf("exports.CommonTagMapper = CommonTagMapper;");
    if (index < 0 || lines[index + 1] !== "CommonTagMapper.maxRatingScore = 1;") {
        throw new Error(`Unexpected generated output for ${file}`);
    }
    [lines[index], lines[index + 1]] = [lines[index + 1], lines[index]];
    [mappings[index], mappings[index + 1]] = [mappings[index + 1], mappings[index]];
    if (lines.join("\n") !== published.trimEnd()) {
        throw new Error(`Generated JavaScript differs from ${file}`);
    }
    map.mappings = encode(mappings);
}

async function main() {
    const entries = [];
    for (const dependency of dependencies) {
        const directory = path.join(root, "node_modules", dependency.name);
        const installed = require(path.join(directory, "package.json")).version;
        if (installed !== dependency.version) {
            throw new Error(`Expected ${dependency.name} ${dependency.version}, found ${installed}`);
        }
        for (const file of javascriptFiles(path.join(directory, "lib")).sort()) {
            const published = fs.readFileSync(file, "utf8");
            if (!published.includes("//# sourceMappingURL=")) continue;
            const relative = path.relative(directory, file).split(path.sep).join("/");
            const key = `${dependency.name}/${relative}`;
            const sourcePath = relative.replace(/\.js$/, ".ts");
            const url = `https://raw.githubusercontent.com/${dependency.repository}/${dependency.commit}/${sourcePath}`;
            const response = await fetch(url);
            if (!response.ok) throw new Error(`Could not download ${url}: HTTP ${response.status}`);
            const source = await response.text();
            const result = ts.transpileModule(source, {
                fileName: path.basename(sourcePath),
                compilerOptions: {
                    target: ts.ScriptTarget.ES2017,
                    module: ts.ModuleKind.CommonJS,
                    sourceMap: true,
                    inlineSources: true
                }
            });
            const map = JSON.parse(result.sourceMapText);
            matchPublishedOutput(result.outputText, published, map, key);
            entries.push({
                file: key,
                sha256: crypto.createHash("sha256").update(published).digest("hex"),
                map
            });
        }
    }
    fs.writeFileSync(
        path.join(root, "source-maps", "dependencies.json"),
        JSON.stringify(entries, null, 2) + "\n"
    );
    console.log(`Generated ${entries.length} dependency source maps.`);
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
