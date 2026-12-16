// Pure policy shared by the brochure route and isolated unit tests.
export function validProjectId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value);
}
export function eligibleProject(project, id) {
  return !!project && validProjectId(id) && project.id === id &&
    project.division === 'Commercial' && project.verificationStatus === 'Developer Verified';
}
export function validAsset(projectId, sha256, objectKey) {
  return validProjectId(projectId) && typeof sha256 === 'string' && /^[a-f0-9]{64}$/.test(sha256) &&
    objectKey === projectId + '/' + sha256 + '.pdf';
}
export function validConsent(body) {
  return !!body && typeof body === 'object' && !Array.isArray(body) &&
    Object.keys(body).length === 1 && body.contactConsent === true;
}
export function validReview(body, projectId) {
  return !!body && typeof body === 'object' && !Array.isArray(body) &&
    Object.keys(body).sort().join(',') === 'objectKey,sha256,sourceVerified,visualPrivacyReviewed' &&
    body.sourceVerified === true && body.visualPrivacyReviewed === true &&
    validAsset(projectId, body.sha256, body.objectKey);
}
