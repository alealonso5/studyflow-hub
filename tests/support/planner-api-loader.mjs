import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

// Execute the actual TS API modules in Node 24 without changing their imports.
// Replace only the Vite-dependent client boundary; schemas/APIs stay real.
const sourceRoot = new URL("../../src/", import.meta.url);
const clientStub = new URL("./supabase-client.stub.mjs", import.meta.url);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase/client") {
      return { url: clientStub.href, shortCircuit: true };
    }
    let candidate;
    if (specifier.startsWith("@/")) candidate = new URL(specifier.slice(2), sourceRoot);
    else if (specifier.startsWith(".") && context.parentURL?.startsWith(sourceRoot.href)) {
      candidate = new URL(specifier, context.parentURL);
    }
    if (candidate && !candidate.pathname.endsWith(".ts")) {
      const typed = new URL(`${candidate.href}.ts`);
      if (existsSync(fileURLToPath(typed))) return { url: typed.href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
