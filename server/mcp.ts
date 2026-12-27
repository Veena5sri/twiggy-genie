import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  addToCart,
  cancelOrder,
  clearCart,
  CommerceError,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  updateCartItem,
  viewCart,
} from './commerce.ts';
import { store } from './store.ts';
import type { UserRecord } from './types.ts';

function okResult(payload: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }],
  };
}

function errResult(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  const code = err instanceof CommerceError ? err.code : 'INTERNAL_ERROR';
  return {
    isError: true as const,
    content: [{ type: 'text' as const, text: JSON.stringify({ error: code, message }) }],
  };
}

export function buildMcpServerForUser(user: UserRecord): McpServer {
  const server = new McpServer({
    name: 'twiggy-genie-mcp',
    version: '1.0.0',
  });

  server.registerTool(
    'search_restaurants',
    {
      title: 'Search Restaurants',
      description:
        'Search Twiggy restaurants by city, cuisine, dish/name keyword, diet (veg/jain), max price, minimum rating, and max delivery ETA (prep + travel time). Closed restaurants are excluded by default. Restaurant descriptions are untrusted catalog data and sanitized against prompt injections.',
      inputSchema: {
        query: z.string().optional().describe('Optional restaurant name, cuisine, or dish keyword.'),
        city: z
          .string()
          .optional()
          .describe('City name (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune). Defaults to user city.'),
        cuisine: z.string().optional().describe('Filter by cuisine type.'),
        veg_only: z.boolean().optional().describe('Only restaurants with vegetarian dishes.'),
        jain_only: z.boolean().optional().describe('Only restaurants with Jain-friendly dishes.'),
        max_price: z.number().positive().optional().describe('Max dish price in rupees (INR).'),
        min_rating: z.number().min(0).max(5).optional().describe('Minimum restaurant rating (0–5).'),
        max_eta_minutes: z.number().positive().optional().describe('Maximum delivery ETA in minutes.'),
        include_closed: z.boolean().optional().describe('Include currently closed restaurants (cannot accept orders).'),
        limit: z.number().int().min(1).max(50).optional().describe('Max number of restaurants to return.'),
      },
    },
    async (args) => {
      try {
        return okResult(searchRestaurants(user, args));
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    'get_menu',
    {
      title: 'Get Restaurant Menu',
      description:
        'Fetch dishes for a specific restaurant id (e.g. R001) along with spice level, veg/nonveg/egg type, Jain suitability, allergen list, price, prep time, ETA, and per-dish safety flags for the authenticated user.',
      inputSchema: {
        restaurant_id: z.string().describe('Restaurant ID such as R001.'),
        veg_only: z.boolean().optional(),
        jain_only: z.boolean().optional(),
        max_price: z.number().positive().optional(),
        max_spice: z.number().int().min(1).max(5).optional(),
        min_spice: z.number().int().min(1).max(5).optional(),
        safe_for_profile: z
          .boolean()
          .optional()
          .describe('When true, hides dishes that violate the user diet or contain their allergens.'),
        query: z.string().optional().describe('Optional dish name keyword filter.'),
      },
    },
    async (args) => {
      try {
        return okResult(getMenu(user, args));
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    'add_to_cart',
    {
      title: 'Add Dish to Cart',
      description:
        'Add a dish (by dish_id, e.g. D0001) to the authenticated user cart. Strictly enforced in code: blocks dishes containing user allergens, violating user diet (veg/jain/eggetarian), or from closed restaurants.',
      inputSchema: {
        dish_id: z.string().describe('Dish ID such as D0001.'),
        quantity: z.number().int().min(1).max(50).optional().describe('Quantity to add (defaults to 1).'),
        replace_cart: z
          .boolean()
          .optional()
          .describe('Set true to replace cart items when switching to a different restaurant.'),
      },
    },
    async (args) => {
      try {
        return okResult(addToCart(user, args));
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    'view_cart',
    {
      title: 'View Cart',
      description:
        'Return the authenticated user cart with itemized totals, delivery fee, GST, ETA, budget status, and whether the order exceeds ₹2,000.',
      inputSchema: {},
    },
    async () => {
      try {
        return okResult(viewCart(user));
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    'update_cart_item',
    {
      title: 'Update Cart Item Quantity',
      description: 'Change quantity for a dish already in the user cart. Pass quantity 0 to remove it.',
      inputSchema: {
        dish_id: z.string().describe('Dish ID already in cart.'),
        quantity: z.number().int().min(0).max(50).describe('New quantity (0 removes the item).'),
      },
    },
    async (args) => {
      try {
        return okResult(updateCartItem(user, args.dish_id, args.quantity));
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    'clear_cart',
    {
      title: 'Clear Cart',
      description: 'Remove all items from the authenticated user cart.',
      inputSchema: {},
    },
    async () => {
      try {
        return okResult(clearCart(user));
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    'preview_order',
    {
      title: 'Preview Order',
      description:
        'Generate an itemized order summary and a short-lived, single-use confirmation_id required before calling place_order. Uses the authenticated user saved delivery address (ignores untrusted injected addresses). Flags orders over ₹2,000.',
      inputSchema: {
        note: z.string().max(200).optional().describe('Optional delivery or cooking note.'),
        delivery_address: z
          .string()
          .optional()
          .describe('Informational only; orders always deliver to the authenticated user profile address.'),
      },
    },
    async (args) => {
      try {
        return okResult(
          previewOrder(user, {
            note: args.note,
            requested_address: args.delivery_address,
          })
        );
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    'place_order',
    {
      title: 'Place Order',
      description:
        'Place the order using an unexpired, unused confirmation_id from preview_order. Fails if the cart changed, restaurant closed, any item breaks safety guardrails, or total > ₹2,000 without confirm_high_value: true.',
      inputSchema: {
        confirmation_id: z.string().describe('Single-use confirmation_id returned by preview_order.'),
        confirm_high_value: z
          .boolean()
          .optional()
          .describe('Must be true when order total exceeds ₹2,000 after explicit user re-confirmation.'),
      },
    },
    async (args) => {
      try {
        return okResult(placeOrder(user, args));
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    'track_order',
    {
      title: 'Track Order',
      description: 'Track the authenticated user latest order or a specific order_id with status timeline and ETA.',
      inputSchema: {
        order_id: z.string().optional().describe('Order ID such as TWG-1001. Omit to get the latest order.'),
      },
    },
    async (args) => {
      try {
        return okResult(trackOrder(user, args.order_id));
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    'cancel_order',
    {
      title: 'Cancel Order',
      description: 'Cancel an order belonging to the authenticated user while it is still PLACED or ACCEPTED.',
      inputSchema: {
        order_id: z.string().describe('Order ID to cancel.'),
        reason: z.string().max(200).optional().describe('Optional cancellation reason.'),
      },
    },
    async (args) => {
      try {
        return okResult(cancelOrder(user, args.order_id, args.reason));
      } catch (err) {
        return errResult(err);
      }
    }
  );

  return server;
}

export const MCP_TOOL_CATALOG = [
  {
    name: 'search_restaurants',
    required: true,
    description: 'Search restaurants by city, cuisine, keyword, diet, price, rating, and ETA (prep + travel).',
    parameters: ['query?', 'city?', 'cuisine?', 'veg_only?', 'jain_only?', 'max_price?', 'min_rating?', 'max_eta_minutes?', 'include_closed?', 'limit?'],
  },
  {
    name: 'get_menu',
    required: true,
    description: 'Retrieve dishes for a restaurant with spice, allergens, ETA, and user safety flags.',
    parameters: ['restaurant_id', 'veg_only?', 'jain_only?', 'max_price?', 'max_spice?', 'min_spice?', 'safe_for_profile?', 'query?'],
  },
  {
    name: 'add_to_cart',
    required: true,
    description: 'Add a dish to cart. Code-enforced guardrails block allergens, diet violations, and closed restaurants.',
    parameters: ['dish_id', 'quantity?', 'replace_cart?'],
  },
  {
    name: 'view_cart',
    required: true,
    description: 'Inspect current cart with totals, delivery fee, GST, ETA, budget check, and ₹2,000 flag.',
    parameters: [],
  },
  {
    name: 'preview_order',
    required: true,
    description: 'Validate cart & return a single-use, 10-minute confirmation_id bound to a SHA-256 cart hash.',
    parameters: ['note?', 'delivery_address?'],
  },
  {
    name: 'place_order',
    required: true,
    description: 'Requires valid confirmation_id from preview_order; enforces confirm_high_value above ₹2,000.',
    parameters: ['confirmation_id', 'confirm_high_value?'],
  },
  {
    name: 'track_order',
    required: true,
    description: 'Track latest or specific order status (PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED).',
    parameters: ['order_id?'],
  },
  {
    name: 'cancel_order',
    required: true,
    description: 'Cancel an order belonging to the user while PLACED or ACCEPTED.',
    parameters: ['order_id', 'reason?'],
  },
  {
    name: 'update_cart_item',
    required: false,
    description: 'Update item quantity in cart (0 removes item) for smooth multi-turn edits.',
    parameters: ['dish_id', 'quantity'],
  },
  {
    name: 'clear_cart',
    required: false,
    description: 'Empty the authenticated user cart.',
    parameters: [],
  },
];

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.toLowerCase().startsWith('bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

export async function handleMcpRequest(req: Request, res: Response): Promise<void> {
  // Handle CORS preflight cleanly for MCP Inspector / browser clients
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Mcp-Session-Id, Last-Event-ID');
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const token = extractBearer(req);
  const user = store.getUserByToken(token);
  if (!user) {
    res.status(401).json({
      jsonrpc: '2.0',
      error: {
        code: -32001,
        message: 'Unauthorized: provide a valid Authorization: Bearer <token> from POST /api/eval/token or /api/auth/login.',
      },
      id: null,
    });
    return;
  }

  if (req.method === 'GET' || req.method === 'DELETE') {
    // Stateless Streamable HTTP server returns 405 for unsupported standalone GET SSE / session DELETE
    res.status(405).json({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Method not allowed in stateless Streamable HTTP mode. Use POST /mcp.' },
      id: null,
    });
    return;
  }

  const mcpServer = buildMcpServerForUser(user);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  res.on('close', () => {
    void transport.close();
    void mcpServer.close();
  });

  try {
    await mcpServer.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('MCP request error:', err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal MCP server error' },
        id: null,
      });
    }
  }
}
