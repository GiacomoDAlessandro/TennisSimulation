export function filterPlayers(list, query) {
    const q = query.trim().toLowerCase();
    if (!q) return list;
    const terms = q.split(/\s+/);
    return list.filter((name) => {
        const parts = String(name).toLowerCase().split(/\s+/);
        return terms.every((term) => parts.some((part) => part.startsWith(term)));
    });
}
