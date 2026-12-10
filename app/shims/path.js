export const dirname = (p) => String(p).replace(/[/\\][^/\\]*$/, '') || '.';
export default { dirname };
