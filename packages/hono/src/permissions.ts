export type Permissions<S extends Statements<S> = Statements> = {
  readonly [Resource in keyof S]?: readonly S[Resource][];
};

export type Statements<S = Record<string, string>> = Record<keyof S, string>;

export function can<S extends Statements<S>, R extends keyof S>(permissions: Permissions<S>, resource: R, action: S[R]) {
  return permissions[resource]?.includes(action) ?? false;
}
