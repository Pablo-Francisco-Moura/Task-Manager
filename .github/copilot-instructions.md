# Project coding conventions

## Types and interfaces

- Put named TypeScript `type` aliases in `src/types/`, name every alias with the `Type` prefix, and export it through `src/types/index.ts`.
- Keep component prop declarations as `interface` in the component file; do not declare component props with `type`.
- Name the main component's props interface exactly `IProps`. For additional component/function prop interfaces in the same file, use `I<ComponentOrFunctionName>Props` (for example, `IRuleFormProps`). Keep all prop-interface names prefixed with `I`.
- Keep non-prop interfaces near their owner when they are implementation details; name them with an `I` prefix. Move shared/domain interfaces to `src/types/` and export them through its index.
- Do not introduce named aliases or domain type declarations inline in components, hooks, routes, or utilities.

## Constants

- Put immutable, fixed project constants in `src/constants/`, export them through `src/constants/index.ts`, and name them in uppercase `UPPER_SNAKE_CASE`.
- Keep runtime-derived or mutable state out of static constants; do not uppercase values that can change during application execution.
- Reuse existing constants rather than repeating fixed values in components, routes, hooks, or utilities.

## Changes and validation

- Preserve existing behavior when applying naming or organization changes.
- Run the narrowest relevant tests, typecheck, and lint after code changes.
