import { getCurrentPlayer } from "@/lib/auth/session";
import { hasTrustedOrigin } from "@/lib/auth/origin";
import { addCardToDeck, DeckOperationError, getPlayerDeck, removeCardFromDeck } from "@/lib/game/decks";

export const runtime = "nodejs";

function failureResponse(error: unknown) {
  if (error instanceof DeckOperationError) {
    const status = error.code === "invalid-card" ? 400 : error.code === "catalog-mismatch" ? 409 : error.code === "not-in-deck" ? 404 : 409;
    const messages = {
      "invalid-card": "Card is not part of the approved catalog.",
      "not-owned": "You do not own this card.",
      "character-limit": "The deck already holds two versions of this character.",
      "rarity-limit": "The deck already holds the maximum number of cards of this rarity.",
      "deck-full": "The deck cannot hold more than ten cards.",
      "not-in-deck": "Card is not in the current deck.",
      "catalog-mismatch": "Deck catalog version is unavailable.",
    } as const;
    return Response.json({ error: messages[error.code], code: error.code }, { status, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json({ error: "Deck could not be updated." }, { status: 500, headers: { "Cache-Control": "no-store" } });
}

async function getPlayerOrResponse() {
  try {
    const player = await getCurrentPlayer();
    return player ?? Response.json({ error: "Unauthorized." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Authentication is temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

async function readCardId(request: Request): Promise<string | null> {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return null;
  try {
    const text = await request.text();
    if (text.length > 1_000) return null;
    const body: unknown = JSON.parse(text);
    if (!body || typeof body !== "object" || Array.isArray(body)) return null;
    const cardId = (body as { cardId?: unknown }).cardId;
    return typeof cardId === "string" && /^[A-Za-z0-9_-]{1,32}$/.test(cardId) ? cardId : null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  if (!hasTrustedOrigin(request)) return Response.json({ error: "Forbidden." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  const player = await getPlayerOrResponse();
  if (player instanceof Response) return player;
  const cardId = await readCardId(request);
  if (!cardId) return Response.json({ error: "A valid cardId is required." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  try {
    await addCardToDeck(player.id, cardId);
    return Response.json(await getPlayerDeck(player), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failureResponse(error);
  }
}

export async function DELETE(request: Request) {
  if (!hasTrustedOrigin(request)) return Response.json({ error: "Forbidden." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  const player = await getPlayerOrResponse();
  if (player instanceof Response) return player;
  const cardId = await readCardId(request);
  if (!cardId) return Response.json({ error: "A valid cardId is required." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  try {
    await removeCardFromDeck(player.id, cardId);
    return Response.json(await getPlayerDeck(player), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failureResponse(error);
  }
}
