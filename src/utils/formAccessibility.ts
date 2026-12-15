/** Use a stable per-form scope (e.g. React useId). Render descriptions only when returned. */
export function accessibleField(scope: string, field: string, options: {
  required?: boolean;
  help?: string;
  error?: string;
  describedBy?: string;
} = {}) {
  if (!scope.trim() || !field.trim()) throw new Error('A form scope and field key are required');
  const id = `tlc-field:${encodeURIComponent(scope)}:${encodeURIComponent(field)}`;
  const help = options.help?.trim() ? { id: `${id}:help`, text: options.help } : undefined;
  const error = options.error?.trim() ? { id: `${id}:error`, text: options.error } : undefined;
  const ids = [...new Set([...(options.describedBy?.split(/\s+/).filter(Boolean) ?? []), ...(help ? [help.id] : []), ...(error ? [error.id] : [])])];
  return {
    labelProps: { htmlFor: id },
    controlProps: {
      id,
      'aria-required': options.required || undefined,
      'aria-invalid': error ? true : undefined,
      'aria-describedby': ids.length ? ids.join(' ') : undefined,
    },
    help,
    error,
  };
}
