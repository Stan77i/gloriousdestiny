// Déclarations minimales de l'environnement Deno utilisées par index.ts (vérification locale).
declare const Deno: {
  env: { get(nom: string): string | undefined }
  serve(gestionnaire: (requete: Request) => Response | Promise<Response>): unknown
}

declare module 'npm:web-push@3.6.7' {
  const webpush: {
    setVapidDetails(sujet: string, publique: string, privee: string): void
    sendNotification(
      abonnement: { endpoint: string; keys: { p256dh: string; auth: string } },
      charge: string,
      options: { TTL: number; urgency: 'very-low' | 'low' | 'normal' | 'high'; topic?: string },
    ): Promise<{ statusCode: number }>
  }
  export default webpush
}
