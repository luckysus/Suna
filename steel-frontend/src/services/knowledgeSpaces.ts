import { knowledgeInfrastructureRequest, knowledgeRequest } from "./knowledgeWorkspace";

export type SpacePermission = "viewer" | "editor";
export type KnowledgeSpace = { id: string; name: string; owner_user_id: number; role: SpacePermission | "admin" };
export type SpaceShare = { space_id: string; space_name: string; permission: SpacePermission; shared_by: number };
export type SpaceMember = { user_id: number; username: string; role: SpacePermission | "admin" };
export type SpaceKnowledgeBase = { id: string; name: string; description: string; permission: SpacePermission };
const spacePath = (id: string) => `/knowledge-spaces/${encodeURIComponent(id)}`;
const sharePath = (kb: string, space?: string) => `/${encodeURIComponent(kb)}/space-shares${space ? `/${encodeURIComponent(space)}` : ""}`;

export const listKnowledgeSpaces = () => knowledgeInfrastructureRequest<{ spaces: KnowledgeSpace[] }>("/knowledge-spaces");
export const createKnowledgeSpace = (name: string) => knowledgeInfrastructureRequest<{ space: KnowledgeSpace }>("/knowledge-spaces", "POST", { name });
export const listSpaceMembers = (id: string) => knowledgeInfrastructureRequest<{ members: SpaceMember[] }>(`${spacePath(id)}/members`);
export const setSpaceMember = (id: string, username: string, role: SpaceMember["role"]) => knowledgeInfrastructureRequest<{username?: string; token?: string}>(`${spacePath(id)}/members`, "PUT", { username, role });
export const removeSpaceMember = (id: string, user: number) => knowledgeInfrastructureRequest(`${spacePath(id)}/members/${user}`, "DELETE");
export const listSpaceKnowledge = (id: string) => knowledgeInfrastructureRequest<{ knowledge_bases: SpaceKnowledgeBase[] }>(`${spacePath(id)}/knowledge-bases`);
export const listSpaceShares = (kb: string) => knowledgeRequest<{ shares: SpaceShare[] }>(sharePath(kb));
export const setSpaceShare = (kb: string, space: string, permission: SpacePermission) => knowledgeRequest(sharePath(kb, space), "PUT", { permission });
export const revokeSpaceShare = (kb: string, space: string) => knowledgeRequest(sharePath(kb, space), "DELETE");
