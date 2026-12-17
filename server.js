import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

const app = express();
app.use(express.json());

const BASE = "https://futures.kraken.com/derivatives/api/v3";

async function kraken(path, params = {}) {
  const url = new URL(BASE + path);

  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(20000)
  });

  if (!response.ok) {
    throw new Error(`Kraken API error: HTTP ${response.status}`);
  }

  return response.json();
}

function createServer() {
  const server = new McpServer({
    name: "kraken-futures",
    version: "1.0.0"
  });

  server.tool(
    "get_futures_tickers",
    "Get Kraken Futures market tickers, optionally filtered by symbol.",
    { symbol: z.string().optional() },
    async ({ symbol }) => {
      const data = await kraken("/tickers");
      const tickers = data.tickers || [];
      const result = symbol
        ? tickers.filter(x => x.symbol === symbol.toUpperCase())
        : tickers;

      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    }
  );

  server.tool(
    "list_futures_instruments",
    "List Kraken Futures instruments, optionally filtered by symbol.",
    { symbol: z.string().optional() },
    async ({ symbol }) => {
      const data = await kraken("/instruments");
      const instruments = data.instruments || [];
      const result = symbol
        ? instruments.filter(x => x.symbol === symbol.toUpperCase())
        : instruments;

      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    }
  );

  server.tool(
    "get_futures_orderbook",
    "Get the order book for a Kraken Futures symbol.",
    { symbol: z.string() },
    async ({ symbol }) => {
      const data = await kraken("/orderbook", {
        symbol: symbol.toUpperCase()
      });

      return { content: [{ type: "text", text: JSON.stringify(data) }] };
    }
  );

  server.tool(
    "get_historical_funding_rates",
    "Get historical funding rates for a Kraken Futures symbol.",
    { symbol: z.string() },
    async ({ symbol }) => {
      const data = await kraken("/historical-funding-rates", {
        symbol: symbol.toUpperCase()
      });

      return { content: [{ type: "text", text: JSON.stringify(data) }] };
    }
  );

  server.tool(
    "get_futures_market_snapshot",
    "Get Kraken Futures tickers and optionally an order book for one symbol.",
    {
      symbol: z.string().optional(),
      include_orderbook: z.boolean().optional()
    },
    async ({ symbol, include_orderbook }) => {
      const tickers = await kraken("/tickers");
      const all = tickers.tickers || [];
      const filtered = symbol
        ? all.filter(x => x.symbol === symbol.toUpperCase())
        : all;

      let orderbook = null;

      if (include_orderbook && symbol) {
        orderbook = await kraken("/orderbook", {
          symbol: symbol.toUpperCase()
        });
      }

      return {
        content: [{
          type: "text",
          text: JSON.stringify({ tickers: filtered, orderbook })
        }]
      };
    }
  );

  return server;
}

app.get("/", (req, res) => {
  res.json({ status: "online", service: "Kraken Futures MCP" });
});

app.get("/test-orderbook", async (req, res) => {
  try {
    const data = await kraken("/orderbook", {
      symbol: "PF_RENDERUSD"
    });

    res.json({
      status: "success",
      symbol: "PF_RENDERUSD",
      data
    });
  } catch (error) {
    res.status(500).json({
      status: "error",
      message: error.message
    });
  }
});

app.get("/test-funding", async (req, res) => {
  try {
    const data = await kraken("/historical-funding-rates", {
      symbol: "PF_RENDERUSD"
    });

    res.json({
      status: "success",
      symbol: "PF_RENDERUSD",
      data
    });
  } catch (error) {
    res.status(500).json({
      status: "error",
      message: error.message
    });
  }
});

app.get("/test-instruments", async (req, res) => {
  try {
    const data = await kraken("/instruments");

    res.json({
      status: "success",
      instrumentCount: data.instruments ? data.instruments.length : 0,
      sample: data.instruments ? data.instruments.slice(0, 2) : data
    });
  } catch (error) {
    res.status(500).json({
      status: "error",
      message: error.message
    });
  }
});

app.all("/mcp", async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "POST required" });
  }

  const server = createServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error("MCP error:", error);
    if (!res.headersSent) {
      res.status(500).json({ error: "MCP request failed" });
    }
  } finally {
    res.on("close", () => {
      transport.close();
      server.close();
    });
  }
});

app.get("/test-kraken", async (req, res) => {
  try {
    const data = await kraken("/tickers");
    res.json({
      status: "success",
      tickerCount: data.tickers ? data.tickers.length : 0,
      sample: data.tickers ? data.tickers.slice(0, 2) : data
    });
  } catch (error) {
    res.status(500).json({
      status: "error",
      message: error.message
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Kraken Futures MCP listening on ${PORT}`);
});
