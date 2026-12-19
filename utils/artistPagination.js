// utils/artistPagination.js

/**
 * Encodes a 0-based `position` into an opaque Base64URL cursor.
 * @param {number} position
 * @returns {string}
 */
const encodeCursor = (position) =>
    Buffer.from(JSON.stringify({ p: position })).toString("base64url");
  
  /**
   * Decodes an opaque cursor back into a 0-based `position`.
   * Returns -1 when no cursor is supplied (starts at index 0).
   * @param {string|null|undefined} cursor
   * @returns {number}
   */
  const decodeCursor = (cursor) => {
    if (!cursor) return -1;
    try {
      const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
      return Number.isInteger(parsed.p) && parsed.p >= 0 ? parsed.p : -1;
    } catch {
      return -1;
    }
  };
  
  /**
   * Clamps requested page size to 1..50.
   * @param {number|string} limit
   * @returns {number}
   */
  const parseLimit = (limit) => {
    const n = Number(limit);
    if (!Number.isFinite(n) || n <= 0) return 20;
    return Math.min(Math.floor(n), 50);
  };
  
  /**
   * Slices an array using the exact same `position` cursor contract as Supabase.
   * @param {Array} list
   * @param {{ cursor?: string|null, limit?: number }} options
   */
  const paginateArray = (list = [], { cursor = null, limit = 20 } = {}) => {
    const safeLimit = parseLimit(limit);
    const lastPosition = decodeCursor(cursor);
    const startIndex = lastPosition + 1;
    const endIndex = startIndex + safeLimit;
  
    const items = list.slice(startIndex, endIndex);
    const hasMore = endIndex < list.length;
    const lastReturnedPosition = startIndex + items.length - 1;
  
    return {
      items,
      nextCursor: hasMore && items.length > 0 ? encodeCursor(lastReturnedPosition) : null,
      hasMore,
      total: list.length,
    };
  };
  
  module.exports = {
    encodeCursor,
    decodeCursor,
    parseLimit,
    paginateArray,
  };