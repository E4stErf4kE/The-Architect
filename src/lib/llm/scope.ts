export const LOCAL_SCOPE = "Scope: the project runs on the user's own machine. Everything local is allowed and normal: dev servers, backends on localhost, database servers such as MySQL, PostgreSQL or Redis, Docker Compose for local services, migrations, seed data and production builds. Only putting the app online is out of scope: hosting providers, VPS, cloud deployment, public domains and deploy pipelines. Do not write steps for those and do not mention them unless the user asks; then say briefly that it is outside The Architect's scope. Never refuse or skip a step because it needs a server or a database. Keep the project ready to deploy later: settings in environment variables with a .env.example, no hardcoded secrets and a working production build."

// Advisory only. Look for command syntax, never general hosting or server vocabulary.
const deployCommand = /(?<![\w-])(?:(?:vercel|netlify|fly)[ \t]+deploy|docker[ \t]+push)(?![\w-])/i
const certbot = /(?:^|[$`;&|:]|\b(?:run|sudo)\b)[ \t]*certbot(?=[ \t]*(?:$|[.`;&|])|[ \t]+(?:-|run\b|certonly\b|renew\b))/im
// Skip common options before matching [user@]host. An option alone is never a destination.
const ssh = /\bssh[ \t]+(?:-(?:[pilFJoLDR][ \t]+\S+|[46AaCfNqvTt]+)[ \t]+)*(?:([\w.-]+)@)?(\[[\da-fA-F:]+\]|[\w:][\w:-]*(?:\.[\w-]+)*)/g
const loopback = /^(?:(?:[\w.-]+\.)?localhost|127(?:\.\d+){1,3}|0\.0\.0\.0|\[?::1\]?)$/i

export function hasDeploymentCommand(text: string) {
  if (deployCommand.test(text) || certbot.test(text)) return true
  for (const [, user, host] of text.matchAll(ssh)) {
    // A bare word after SSH can be prose such as "SSH keys".
    if ((user || /[.:-]/.test(host)) && !loopback.test(host)) return true
  }
  return false
}
