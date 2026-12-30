/** Share identical reads while checking a page. Never reused across requests. */
export function createCostSheetReadCache(db: any) {
  const delegates = new Map<string, any>();
  const reads = new Map<string, Promise<any>>();
  const readMethods = new Set(["findUnique", "findFirst", "findMany"]);
  return new Proxy(db, {
    get(target, model) {
      const value = target[model];
      if (typeof model !== "string" || !value || typeof value !== "object" || model.startsWith("$")) return value;
      if (!delegates.has(model)) {
        delegates.set(model, new Proxy(value, {
          get(delegate, method) {
            const query = delegate[method];
            if (typeof method !== "string" || !readMethods.has(method) || typeof query !== "function") return query;
            return (args: any) => {
              const key = `${model}:${method}:${JSON.stringify(args)}`;
              if (!reads.has(key)) reads.set(key, Promise.resolve(query.call(delegate, args)));
              return reads.get(key)!;
            };
          },
        }));
      }
      return delegates.get(model);
    },
  });
}
