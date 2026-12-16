export function validProjectId(value: unknown): value is string;
export function eligibleProject(project: {id?: string; division?: string; verificationStatus?: string} | null | undefined, id: unknown): boolean;
export function validAsset(projectId: unknown, sha256: unknown, objectKey: unknown): boolean;
export function validConsent(body: unknown): boolean;
export function validReview(body: unknown, projectId: unknown): boolean;
