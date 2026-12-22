const skinModules = import.meta.glob('./assets/skins/*.jpg', {
  eager: true, query: '?url', import: 'default',
}) as Record<string, string>;

export const builtinSkins = Object.keys(skinModules)
  .sort()
  .map(path => ({ name: path.split('/').pop() ?? path, url: skinModules[path] }));
