// Words Brandon added in WebForge's spellchecker (#23), in their own table in glossary.db.
// WebForge owns the client half (bmbell23/WebForge#603): GET merges these with the glossary terms.
const glossary = require('./glossary.js');

// Same rule as WebForge's cleanWord: what it can send, we must accept, or its queue gets stuck.
const WORD_RE = /^[\p{L}][\p{L}\p{M}\p{Nd}'’-]{0,63}$/u;

// Exact-case matches on purpose: the spellchecker is case-sensitive, so "shallan" and "Shallan" differ.
function added() {
    return glossary.conn().prepare('SELECT word, added_at FROM spelling_words ORDER BY word COLLATE NOCASE, word').all()
        .map(r => ({ word: r.word, addedAt: r.added_at }));
}

function words() {
    return [...new Set([...added().map(a => a.word), ...glossary.list().map(t => t.term)])];
}

// Returns true when the word is new, false when it was already there.
function add(input) {
    const word = typeof input === 'string' ? input.trim() : '';
    if (!WORD_RE.test(word)) throw { status: 400, message: 'word must be a single word (letters first, max 64 characters)' };
    return glossary.conn().prepare('INSERT OR IGNORE INTO spelling_words (word, added_at) VALUES (?, ?)')
        .run(word, new Date().toISOString()).changes > 0;
}

function remove(word) {
    const result = glossary.conn().prepare('DELETE FROM spelling_words WHERE word = ?').run(word);
    if (!result.changes) throw { status: 404, message: `"${word}" is not in the spelling list` };
}

module.exports = { added, words, add, remove };
