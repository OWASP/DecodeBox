// Plain SDK values, before Markdown encoding. The build compares these with the rendered cells.
export function argumentCells(arg) {
  const constraints = [
    arg.options?.map((option) => {
      const label = arg.optionLabels?.[option];
      return label && label !== option ? label + ' (' + option + ')' : option;
    }).join(', '),
    arg.toggleValues && 'Formats: ' + arg.toggleValues.join(', '),
    arg.toggleValue && 'Default format: ' + arg.toggleValue,
    arg.min !== undefined && 'Minimum: ' + arg.min,
    arg.max !== undefined && 'Maximum: ' + arg.max,
    arg.hint,
  ].filter(Boolean).join('. ');
  return [arg.name, arg.type, JSON.stringify(arg.value), constraints];
}
