# Discord Bot (minimal)

Un petit bot Discord en Node.js utilisant `discord.js`.

Prérequis
- Node.js >= 16.9

Installation

```bash
npm install
```

Configuration

1. Créez une application et un bot sur le portail Discord Developer.
2. Copiez le token du bot.
3. Dupliquez `.env.example` en `.env` et collez votre token :

```
DISCORD_TOKEN=VOTRE_TOKEN_ICI
```

Lancer le bot

```bash
npm start
```

Commandes disponibles
- `!ping` — répond `Pong!`
- `!say <message>` — le bot renvoie le message fourni

Notes
- Pour que `MessageContent` fonctionne, activez l'intent `Message Content Intent` dans le portail développeur si nécessaire.
- Invitez le bot via le lien d'invitation avec les scopes `bot` et les permissions souhaitées.
