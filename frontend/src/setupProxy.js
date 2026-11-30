const { createProxyMiddleware } = require("http-proxy-middleware");

// Used only by the local development server to forward /api requests without the /api prefix
module.exports = function setupProxy(app) {
    app.use(
        "/api",
        createProxyMiddleware({
            target: "http://localhost:3001",
            changeOrigin: true,
            pathRewrite: {
                "^/api": ""
            }
        })
    );
};
