/**
 * Mapa exhaustivo de manejadores por discriminante `action.type` para reducers
 * basados en uniones discriminadas.
 */
export type ActionHandlerMap<TState, TAction extends { type: string }> = {
  [K in TAction["type"]]: (
    state: TState,
    action: Extract<TAction, { type: K }>,
  ) => TState;
};

/**
 * Despacha una acción sobre un mapa de manejadores tipado por discriminante,
 * preservando la inferencia de `TState` y `TAction` en los consumidores.
 */
export function dispatchActionMap<TState, TAction extends { type: string }>(
  handlers: ActionHandlerMap<TState, TAction>,
  state: TState,
  action: TAction,
): TState {
  const key: TAction["type"] = action.type;
  const handler = handlers[key] as (
    current: TState,
    act: TAction,
  ) => TState;
  return handler(state, action);
}
