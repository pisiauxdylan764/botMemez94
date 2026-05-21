const { Client, GatewayIntentBits, Partials, ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
require('dotenv').config();
const tour = require('./tournament');
const pendingActions = new Map();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers
  ],
  partials: [Partials.Message, Partials.Channel, Partials.Reaction]
});

client.once('ready', async () => {
  console.log(`Connecté en tant que ${client.user.tag}`);
  const commands = [
    {
      name: 'tournament_create',
      description: 'Publie le message d\'inscription avec boutons et indique la date/heure de lancement',
      options: [
        {
          name: 'date',
          description: 'Date du tournoi (ex: 21/05/2026)',
          type: 3,
          required: false
        },
        {
          name: 'time',
          description: 'Heure du tournoi (ex: 20:00)',
          type: 3,
          required: false
        }
      ]
    },
    {
      name: 'generate_tournament',
      description: 'Génère le tournoi et répartit automatiquement les participants',
      options: [
        {
          name: 'size',
          description: 'Taille du tournoi',
          type: 4,
          required: false,
          choices: [
            { name: '16', value: 16 },
            { name: '20', value: 20 },
            { name: '24', value: 24 },
            { name: '28', value: 28 },
            { name: '32', value: 32 }
          ]
        }
      ]
    },
    {
      name: 'signup_list',
      description: 'Affiche la liste actuelle des managers inscrits et leurs Co-GM'
    }
  ];
  try {
    for (const [guildId, guild] of client.guilds.cache) {
      await guild.commands.set(commands);
    }
  } catch (err) {
    console.error('Échec enregistrement commandes:', err);
  }
});

function buildSignupEmbed() {
  const signups = tour.getSignups();
  const players = signups.filter(s => s.role === 'player');
  const cogms = signups.filter(s => s.role === 'cogm');
  const status = players.length < 16 ? '🌙 Veille du dragon (au moins 16 managers)' : '🌌 L\'heure du dragon approche';
  const embed = new EmbedBuilder()
    .setTitle('🐉 Tournoi Dragon Nocturne')
    .setDescription('La nuit est tombée sur l\'arène. Inscrivez votre équipe, ajoutez un Co-GM ou retirez-vous avant l\'appel du dragon.')
    .setColor(0x2C3E50)
    .setThumbnail('https://i.imgur.com/4Q8t0qO.png')
    .setTimestamp();

  embed.addFields([
    { name: '🌑 État de l\'inscription', value: `${status}\n🔹 ${players.length} managers inscrits`, inline: false }
  ]);

  if (players.length) {
    const cogmByOwner = new Map();
    cogms.forEach(p => {
      if (p.partnerOf) cogmByOwner.set(p.partnerOf, p.userId);
    });
    embed.addFields({
      name: 'Managers inscrits',
      value: players.map((p, index) => {
        const cogmId = cogmByOwner.get(p.userId);
        const cogmLabel = cogmId ? ` — Co-GM: <@${cogmId}>` : '';
        return `${index + 1}. **${p.teamName || 'Sans équipe'}** — <@${p.userId}>${cogmLabel}`;
      }).join('\n'),
      inline: false
    });
  } else {
    embed.addFields({ name: 'Managers inscrits', value: 'Aucun manager pour le moment.', inline: false });
  }

  if (cogms.length) {
    const orphanCogms = cogms.filter(p => !p.partnerOf);
    if (orphanCogms.length) {
      embed.addFields({
        name: 'Co-GM sans manager associé',
        value: orphanCogms.map(p => `• <@${p.userId}>`).join('\n'),
        inline: false
      });
    }
  }

  return embed;
}

function buildSignupComponents() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('signup').setLabel('S\'inscrire').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('add_cogm').setLabel('Ajouter Co-GM').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('unregister').setLabel('Se désinscrire').setStyle(ButtonStyle.Secondary)
  );
  return [row];
}

function parseMention(value) {
  if (!value) return null;
  const mentionMatch = value.match(/^<@!?(\d+)>$/);
  if (mentionMatch) return mentionMatch[1];
  if (/^\d+$/.test(value)) return value;
  return null;
}

async function updateSignupMessage() {
  const msgRef = tour.getCurrentSignupMessage();
  if (!msgRef) return;
  try {
    const channel = await client.channels.fetch(msgRef.channelId);
    const message = await channel.messages.fetch(msgRef.messageId);
    await message.edit({ embeds: [buildSignupEmbed()], components: buildSignupComponents() });
  } catch (err) {
    console.error('Impossible de mettre à jour le message d\'inscription:', err);
  }
}

client.on('messageCreate', async (message) => {
  if (message.author.bot) return;
  const pending = pendingActions.get(message.author.id);
  if (!pending || pending.type !== 'add_cogm') return;
  pendingActions.delete(message.author.id);

  const partnerId = parseMention(message.content.trim());
  if (!partnerId) {
    await message.reply({ content: 'Mention invalide. Utilisez @utilisateur ou un ID.', allowedMentions: { repliedUser: false } });
    return;
  }

  if (partnerId === message.author.id) {
    await message.reply({ content: 'Vous ne pouvez pas vous ajouter comme Co-GM.', allowedMentions: { repliedUser: false } });
    return;
  }

  let partnerMember;
  try {
    partnerMember = await message.guild.members.fetch(partnerId);
  } catch (err) {
    await message.reply({ content: 'Utilisateur introuvable sur ce serveur.', allowedMentions: { repliedUser: false } });
    return;
  }

  const ownerId = message.author.id;
  const ownerName = `${message.author.username}#${message.author.discriminator}`;
  const partnerName = `${partnerMember.user.username}#${partnerMember.user.discriminator}`;
  tour.addCoGM(ownerId, ownerName, partnerId, partnerName);
  await message.reply({ content: `Co-GM <@${partnerId}> ajouté avec succès ✅`, allowedMentions: { users: [partnerId] } });
  await updateSignupMessage();
  try {
    await message.delete();
  } catch (err) {
    console.warn('Impossible de supprimer le message de mention:', err.message);
  }
});

client.on('interactionCreate', async (interaction) => {
  if (interaction.isButton()) {
    if (interaction.customId === 'signup') {
      const modal = new ModalBuilder()
        .setCustomId('signup_modal')
        .setTitle('Inscription Tournoi')
        .addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('teamName')
              .setLabel('Nom de l\'équipe')
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
          )
        );
      return interaction.showModal(modal);
    }

    if (interaction.customId === 'add_cogm') {
      pendingActions.set(interaction.user.id, { type: 'add_cogm', channelId: interaction.channel.id });
      await interaction.reply({ content: 'Envoyez maintenant en chat la mention de votre Co-GM (@utilisateur ou ID).', ephemeral: true });
      return;
    }

    if (interaction.customId === 'unregister') {
      const changed = tour.removeSignup(interaction.user.id);
      await interaction.reply({ content: changed ? 'Vous êtes désinscrit ✅' : 'Vous n\'étiez pas inscrit.', ephemeral: true });
      await updateSignupMessage();
      return;
    }
  }

  if (interaction.isModalSubmit()) {
    const userId = interaction.user.id;
    const username = `${interaction.user.username}#${interaction.user.discriminator}`;

    if (interaction.customId === 'signup_modal') {
      const teamName = interaction.fields.getTextInputValue('teamName');
      tour.addSignup(userId, username, teamName);
      await interaction.reply({ content: `Inscription confirmée avec l'équipe **${teamName}** ✅`, ephemeral: true });
      await updateSignupMessage();
      return;
    }
  }

  if (!interaction.isCommand()) return;
  const { commandName } = interaction;
  if (commandName === 'tournament_create') {
    const dateOption = interaction.options.getString('date');
    const timeOption = interaction.options.getString('time');
    const launchTimestamp = dateOption
      ? `${dateOption}${timeOption ? ' à ' + timeOption : ''}`
      : new Date().toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
    const embed = buildSignupEmbed();
    embed.addFields({ name: '📅 Date de lancement', value: `${launchTimestamp}`, inline: false });
    const components = buildSignupComponents();
    const sent = await interaction.reply({ embeds: [embed], components, fetchReply: true });
    tour.setCurrentSignupMessage(sent.channel.id, sent.id);
    return;
  }

  if (commandName === 'generate_tournament') {
    await interaction.deferReply();
    const size = interaction.options.getInteger('size') || 32;
    try {
      await runGenerate(interaction.guild, interaction.channel, size);
      await interaction.editReply(`Tournoi ${size} généré avec succès.`);
    } catch (err) {
      await interaction.editReply(`Erreur: ${err.message}`);
    }
    return;
  }

  if (commandName === 'signup_list') {
    const signups = tour.getSignups();
    const managers = signups.filter(s => s.role === 'player');
    const cogms = signups.filter(s => s.role === 'cogm');
    const cogmByOwner = new Map();
    cogms.forEach(c => {
      if (c.partnerOf) cogmByOwner.set(c.partnerOf, c.userId);
    });

    const embed = new EmbedBuilder()
      .setTitle('� Table ronde des managers')
      .setDescription(`🔥 **${managers.length} manager(s) inscrits** dans l'arène du dragon`)
      .setColor(0xE74C3C)
      .setFooter({ text: 'Les dragons veillent sur le tournoi.' })
      .setTimestamp();

    if (managers.length) {
      const list = managers.map((m, index) => {
        const cogmId = cogmByOwner.get(m.userId);
        const cogmText = cogmId ? ` — Co-GM: <@${cogmId}>` : '';
        return `${index + 1}. **${m.teamName || 'Équipe sans nom'}** — <@${m.userId}>${cogmText}`;
      }).join('\n');
      embed.addFields({ name: '🔥 Armée des managers', value: list, inline: false });
    } else {
      embed.addFields({ name: '🔥 Armée des managers', value: 'Aucun manager dans l’arène pour le moment.', inline: false });
    }

    const orphanCogms = cogms.filter(c => !c.partnerOf);
    if (orphanCogms.length) {
      embed.addFields({ name: '🐲 Co-GM libres', value: orphanCogms.map(c => `• <@${c.userId}>`).join('\n'), inline: false });
    }

    return interaction.reply({ embeds: [embed], ephemeral: false });
  }
});

async function runGenerate(guild, channel, size = 32) {
  const signups = tour.getSignups();
  const players = signups.filter(s => s.role === 'player');
  if (players.length < size) throw new Error(`Pas assez de participants (${size} requis)`);
  const groups = tour.generateGroups(signups, size);
  for (const [groupName, members] of Object.entries(groups)) {
    let role = guild.roles.cache.find(r => r.name === `Groupe ${groupName}`);
    if (!role) role = await guild.roles.create({ name: `Groupe ${groupName}`, mentionable: true });
    for (const m of members) {
      try {
        const member = await guild.members.fetch(m.userId);
        await member.roles.add(role);
      } catch (err) {
        console.warn(`Impossible d\'attribuer le rôle au membre ${m.userId}:`, err.message);
      }
    }
  }

  let participantRole = guild.roles.cache.find(r => r.name === 'Participant');
  if (!participantRole) participantRole = await guild.roles.create({ name: 'Participant' });
  let cogmRole = guild.roles.cache.find(r => r.name === 'Co-GM');
  if (!cogmRole) cogmRole = await guild.roles.create({ name: 'Co-GM' });
  for (const s of signups) {
    try {
      const member = await guild.members.fetch(s.userId);
      if (s.role === 'player') await member.roles.add(participantRole);
      if (s.role === 'cogm') await member.roles.add(cogmRole);
    } catch (err) {
      console.warn(`Impossible d\'attribuer rôle au membre ${s.userId}:`, err.message);
    }
  }

  const embed = new EmbedBuilder().setTitle('Tournoi généré').setColor(0xFFD700);
  for (const [g, m] of Object.entries(groups)) {
    embed.addFields({ name: `Groupe ${g}`, value: m.map(x => `**${x.teamName || 'Sans équipe'}** — <@${x.userId}>`).join('\n') || '—' });
  }
  await channel.send({ embeds: [embed] });
  tour.clearSignups();
}

client.login(process.env.DISCORD_TOKEN).catch(err => {
  console.error('Échec de connexion :', err);
  process.exit(1);
});
