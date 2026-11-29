/**
 * Estado del panel de mensajería (lista de conversaciones, chat abierto y
 * diálogo de «nuevo mensaje»). Vive fuera del componente para poder probar las
 * transiciones sin navegador: el fallo que arregla es que, al cerrar el chat,
 * la lista de conversaciones se quedaba cerrada y no había forma de volver.
 */

/** Conversación abierta: contacto y nombre visible. */
export interface ChatThread<TId extends string = string> {
  id: TId;
  name: string;
}

export interface ChatPanelState<TId extends string = string> {
  /** Lista de conversaciones desplegada bajo el icono del sobre. */
  listOpen: boolean;
  /** Conversación abierta en el panel lateral (`null` = ninguna). */
  thread: ChatThread<TId> | null;
  /** Diálogo de «nuevo mensaje» abierto. */
  composerOpen: boolean;
}

export type ChatPanelAction<TId extends string = string> =
  | { type: "toggle-list" }
  | { type: "dismiss" }
  | { type: "open-thread"; thread: ChatThread<TId> }
  | { type: "close-thread" }
  | { type: "open-composer" }
  | { type: "close-composer" }
  | { type: "sent"; thread: ChatThread<TId> };

/** Estado inicial: todo cerrado. */
export function initialChatPanel<TId extends string = string>(): ChatPanelState<TId> {
  return { listOpen: false, thread: null, composerOpen: false };
}

/** ¿Hay alguna ventana abierta (chat o alta de mensaje)? */
export function isModalOpen(state: ChatPanelState): boolean {
  return state.thread !== null || state.composerOpen;
}

/**
 * ¿Un clic fuera del panel debe cerrar la lista? Solo cuando no hay ninguna
 * ventana abierta: con el chat en pantalla, el clic que se lleva por delante el
 * chat (su velo o el botón de cerrar) no debe cerrar además la lista, porque es
 * la forma de volver a la conversación.
 */
export function closesListOnOutsideClick(state: ChatPanelState): boolean {
  return state.listOpen && !isModalOpen(state);
}

type ChatPanelActionHandler<TId extends string> = {
  [K in ChatPanelAction<TId>["type"]]: (
    state: ChatPanelState<TId>,
    action: Extract<ChatPanelAction<TId>, { type: K }>,
  ) => ChatPanelState<TId>;
};

const CHAT_PANEL_HANDLERS: ChatPanelActionHandler<string> = {
  "toggle-list": (state) => ({ ...state, listOpen: !state.listOpen }),
  dismiss: (state) => ({ ...state, listOpen: false }),
  "open-thread": (state, action) => ({
    ...state,
    listOpen: true,
    composerOpen: false,
    thread: action.thread,
  }),
  "close-thread": (state) => ({ ...state, listOpen: true, thread: null }),
  "open-composer": (state) => ({ ...state, composerOpen: true }),
  "close-composer": (state) => ({ ...state, composerOpen: false }),
  sent: (state, action) => ({
    ...state,
    listOpen: true,
    composerOpen: false,
    thread: action.thread,
  }),
};

export function chatPanelReducer<TId extends string>(
  state: ChatPanelState<TId>,
  action: ChatPanelAction<TId>,
): ChatPanelState<TId> {
  const handler = CHAT_PANEL_HANDLERS[action.type] as unknown as (
    s: ChatPanelState<TId>,
    a: ChatPanelAction<TId>,
  ) => ChatPanelState<TId>;
  return handler(state, action);
}
