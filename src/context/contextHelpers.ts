export function matchesShortcut(e: KeyboardEvent, binding: string): boolean {
  if (!binding) return false;
  if (binding === 'Space' || binding.startsWith('Arrow')) {
    return e.code === binding;
  }
  return e.key.toLowerCase() === binding.toLowerCase();
}
