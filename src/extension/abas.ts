/** Grupo de abas dedicado ("Claude") e aba alvo. A IA nunca age fora deste grupo. */
import { anexar } from "./cdp.ts";

export const TITULO_GRUPO = "Claude";

async function lerAlvo(): Promise<number | undefined> {
  return (await chrome.storage.session.get("alvo")).alvo as number | undefined;
}
async function definirAlvo(id: number | undefined): Promise<void> {
  if (id === undefined) await chrome.storage.session.remove("alvo");
  else await chrome.storage.session.set({ alvo: id });
}

chrome.tabs.onRemoved.addListener(async (tabId) => {
  if ((await lerAlvo()) === tabId) await definirAlvo(undefined);
});

/** Id do grupo dedicado, se existir. */
export async function grupoAtual(): Promise<number | undefined> {
  const { grupo } = await chrome.storage.session.get("grupo");
  if (typeof grupo === "number") {
    try {
      await chrome.tabGroups.get(grupo);
      return grupo;
    } catch {
      /* o grupo some quando a última aba dele fecha */
    }
  }
  const [achado] = await chrome.tabGroups.query({ title: TITULO_GRUPO });
  if (achado) await chrome.storage.session.set({ grupo: achado.id });
  return achado?.id;
}

export async function abasDoGrupo(): Promise<chrome.tabs.Tab[]> {
  const grupo = await grupoAtual();
  return grupo === undefined ? [] : chrome.tabs.query({ groupId: grupo });
}

async function pertenceAoGrupo(tabId: number): Promise<boolean> {
  const grupo = await grupoAtual();
  if (grupo === undefined) return false;
  try {
    return (await chrome.tabs.get(tabId)).groupId === grupo;
  } catch {
    return false;
  }
}

async function exigirDoGrupo(tabId: number): Promise<void> {
  if (!(await pertenceAoGrupo(tabId)))
    throw new Error(
      `A aba ${tabId} não pertence ao grupo "${TITULO_GRUPO}". Só as abas desse grupo podem ser controladas; ` +
        "use tabs_list para ver quais são, ou tab_create para abrir uma.",
    );
}

/** Abre uma aba em branco no grupo (criando o grupo se preciso), anexa o debugger e a torna alvo. */
export async function criarAbaEmBranco(): Promise<number> {
  const aba = await chrome.tabs.create({ url: "about:blank", active: true });
  const id = aba.id!;
  const grupo = await grupoAtual();
  let novoGrupo: number;
  try {
    novoGrupo = await chrome.tabs.group(grupo === undefined ? { tabIds: [id] } : { tabIds: [id], groupId: grupo });
  } catch {
    // Grupo em outra janela: cria um novo nesta.
    novoGrupo = await chrome.tabs.group({ tabIds: [id] });
  }
  if (novoGrupo !== grupo) await chrome.tabGroups.update(novoGrupo, { title: TITULO_GRUPO, color: "orange" });
  await chrome.storage.session.set({ grupo: novoGrupo });
  await anexar(id);
  await definirAlvo(id);
  return id;
}

/** Aba em que uma tool deve agir: a pedida (se for do grupo) ou a alvo; sem alvo, cria uma. */
export async function resolverAba(aba?: number): Promise<number> {
  if (aba !== undefined) {
    await exigirDoGrupo(aba);
    await anexar(aba);
    return aba;
  }
  const alvo = await lerAlvo();
  if (alvo !== undefined && (await pertenceAoGrupo(alvo))) {
    await anexar(alvo);
    return alvo;
  }
  return criarAbaEmBranco();
}

export async function listar(): Promise<{ id: number; url: string; titulo: string; alvo: boolean }[]> {
  const alvo = await lerAlvo();
  return (await abasDoGrupo()).map((a) => ({
    id: a.id!,
    url: a.url ?? a.pendingUrl ?? "",
    titulo: a.title ?? "",
    alvo: a.id === alvo,
  }));
}

export async function selecionar(id: number): Promise<void> {
  await exigirDoGrupo(id);
  await chrome.tabs.update(id, { active: true });
  await anexar(id);
  await definirAlvo(id);
}

export async function fechar(id: number): Promise<void> {
  await exigirDoGrupo(id);
  if ((await lerAlvo()) === id) await definirAlvo(undefined);
  await chrome.tabs.remove(id);
}
