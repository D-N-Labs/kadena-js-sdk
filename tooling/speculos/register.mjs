import { registerHooks } from 'node:module';

const RETRY_CODES = new Set([
  'ERR_MODULE_NOT_FOUND',
  'ERR_UNSUPPORTED_DIR_IMPORT',
]);

function withJsonAttribute(result) {
  if (result.url.includes('/node_modules/') && result.url.endsWith('.json')) {
    return {
      ...result,
      importAttributes: { ...result.importAttributes, type: 'json' },
    };
  }
  return result;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return withJsonAttribute(nextResolve(specifier, context));
    } catch (error) {
      const fromDependency =
        context.parentURL?.includes('/node_modules/') ?? false;
      if (
        !fromDependency ||
        !specifier.startsWith('.') ||
        !RETRY_CODES.has(error?.code)
      ) {
        throw error;
      }
      for (const suffix of ['.js', '/index.js']) {
        try {
          return withJsonAttribute(
            nextResolve(`${specifier}${suffix}`, context),
          );
        } catch {
          // try next suffix
        }
      }
      throw error;
    }
  },
});
