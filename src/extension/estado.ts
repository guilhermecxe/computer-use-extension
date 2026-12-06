/** Estado da conexão com o servidor, guardado em chrome.storage.session e mostrado na tela de configuração. */
export type EstadoConexao = "nao-configurada" | "conectada" | "desconectada" | "token-recusado";

export const ROTULO_ESTADO: Record<EstadoConexao, string> = {
  "nao-configurada": "Não configurada",
  conectada: "Conectada",
  desconectada: "Desconectada",
  "token-recusado": "Token recusado",
};

export async function definirEstado(estado: EstadoConexao): Promise<void> {
  await chrome.storage.session.set({ estadoConexao: estado });
}
