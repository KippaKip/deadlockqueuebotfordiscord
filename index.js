require("dotenv").config();
console.log("START");
const {
  Client,
  GatewayIntentBits,
  Events,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  REST,
  Routes,
  SlashCommandBuilder
} = require("discord.js");

async function updatePanel() {
  if (!lobbyPanelMessage) return;

  const guild = lobbyPanelMessage.guild;
  const embed = buildLobbyEmbed(guild);

  await lobbyPanelMessage.edit({ embeds: [embed] });
}

/* =========================
   CLIENT
   ========================= */

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMembers
  ]
});

/* =========================
   CONFIG
   ========================= */

const VC_LIMIT = 6;

const LOBBIES = {
  hidden: {
    name: "♛⛓ Hidden King ⛓♛",
    channelId: "1508146253182013453",
    color: 0xd35400
  },
  arch: {
    name: "♚♥ Arch Mother ♥♚",
    channelId: "1508146963370217532",
    color: 0x74b9ff
  }
};

const BANNER = "https://i.imgur.com/go5i4Ze.png";

/* =========================
   SPECTATORS (FIXED SYSTEM)
   ========================= */

const spectators = {
  hidden: new Set(),
  arch: new Set()
};

function resetSpectator(memberId) {
  spectators.hidden.delete(memberId);
  spectators.arch.delete(memberId);
}

/* =========================
   PANEL CACHE
   ========================= */

let lobbyPanelMessage = null;

/* =========================
   HELPERS
   ========================= */

function getLobbyChannel(guild, key) {
  return guild.channels.cache.get(LOBBIES[key].channelId);
}

/* =========================
   EMBED BUILDER (FIXED DISPLAY)
   ========================= */

function buildLobbyEmbed(guild) {
  const hiddenChannel = getLobbyChannel(guild, "hidden");
  const archChannel = getLobbyChannel(guild, "arch");

  const hiddenMembers = hiddenChannel
    ? [...hiddenChannel.members.values()]
    : [];

  const archMembers = archChannel
    ? [...archChannel.members.values()]
    : [];

  const hiddenList = hiddenMembers.length
    ? hiddenMembers
        .map(m => {
          const isSpectator = spectators.hidden.has(m.id);
          return `• ${m.displayName}${isSpectator ? " (spectating)" : ""}`;
        })
        .join("\n")
    : "• Awaiting your pledge";

  const archList = archMembers.length
    ? archMembers
        .map(m => {
          const isSpectator = spectators.arch.has(m.id);
          return `• ${m.displayName}${isSpectator ? " (spectating)" : ""}`;
        })
        .join("\n")
    : "• Awaiting your pledge";

  return new EmbedBuilder()
    .setTitle("The Cursed Apple Awaits")
    .setDescription(
      "Choose your patron:\n\n" +
      `♛⛓ Hidden King ⛓♛\n${hiddenList}\n👁 Spectators: ${spectators.hidden.size}\n\n` +
      `♚♥ Arch Mother ♥♚\n${archList}\n👁 Spectators: ${spectators.arch.size}`
    )
    .setColor(0x2b2d31)
    .setImage(BANNER);
}

/* =========================
   SLASH COMMAND
   ========================= */

const commands = [
  new SlashCommandBuilder()
    .setName("lobbies")
    .setDescription("Choose your patron")
    .toJSON()
];

const rest = new REST({ version: "10" }).setToken(process.env.DISCORD_TOKEN);

/* =========================
   READY
   ========================= */

client.once(Events.ClientReady, async () => {
  console.log(`Logged in as ${client.user.tag}`);

  try {
    await rest.put(
      Routes.applicationGuildCommands(
        client.user.id,
        "1508146252360060988"
      ),
      { body: commands }
    );

    console.log("Slash command registered.");
  } catch (err) {
    console.error(err);
  }
});

/* =========================
   PANEL
   ========================= */

async function sendLobbyPanel(channel) {
  const embed = buildLobbyEmbed(channel.guild);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("join_hidden")
      .setLabel("♛⛓ Hidden King ⛓♛")
      .setStyle(ButtonStyle.Danger),

    new ButtonBuilder()
      .setCustomId("join_arch")
      .setLabel("♚♥ Arch Mother ♥♚")
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId("watch_hidden")
      .setLabel("👁 Watch Hidden King")
      .setStyle(ButtonStyle.Secondary),

    new ButtonBuilder()
      .setCustomId("watch_arch")
      .setLabel("👁 Watch Arch Mother")
      .setStyle(ButtonStyle.Secondary)
  );

  lobbyPanelMessage = await channel.send({
    embeds: [embed],
    components: [row]
  });
}

/* =========================
   AUTO UPDATE (FIXED)
   ========================= */

client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
  if (!lobbyPanelMessage) return;

  try {
    const guild = lobbyPanelMessage.guild;

    const hiddenId = LOBBIES.hidden.channelId;
    const archId = LOBBIES.arch.channelId;

    const memberId = oldState.member?.id || newState.member?.id;
    if (!memberId) return;

    const oldChannel = oldState.channelId;
    const newChannel = newState.channelId;

    const wasHidden = oldChannel === hiddenId;
    const wasArch = oldChannel === archId;

    const isStillHidden = newChannel === hiddenId;
    const isStillArch = newChannel === archId;

    // =========================
    // REMOVE SPECTATOR IF THEY LEAVE LOBBY VC
    // =========================
    if ((wasHidden && !isStillHidden) || (wasArch && !isStillArch)) {
      resetSpectator(memberId);

      // OPTIONAL FIX: unmute when leaving spectate
      try {
        const member = await guild.members.fetch(memberId);
        if (member.voice.serverMute) {
          await member.voice.setMute(false);
        }
      } catch (err) {
        console.log("Unmute failed:", err.message);
      }
    }

    // =========================
    // ADD SPECTATOR IF THEY JOIN VIA BOT FLOW
    // (optional safety sync)
    // =========================
    if (newChannel === hiddenId || newChannel === archId) {
      // do nothing unless they clicked watch button (already tracked)
    }

    const embed = buildLobbyEmbed(guild);
    await lobbyPanelMessage.edit({ embeds: [embed] });

  } catch (err) {
    console.error(err);
  }
});
/* =========================
   INTERACTIONS
   ========================= */

client.on(Events.InteractionCreate, async interaction => {

  if (interaction.isChatInputCommand()) {
    if (interaction.commandName === "lobbies") {
      await sendLobbyPanel(interaction.channel);

      return interaction.reply({
        content: "Behold, the patrons!",
        flags: 64
      });
    }
  }

  if (!interaction.isButton()) return;

  const guild = interaction.guild;
  if (!guild) return;

  const member = await guild.members.fetch(interaction.user.id);

  /* =========================
     JOIN LOGIC
     ========================= */

  let key;
  if (interaction.customId === "join_hidden") key = "hidden";
  if (interaction.customId === "join_arch") key = "arch";

  if (key) {
    const lobby = LOBBIES[key];
    const channel = getLobbyChannel(guild, key);

    try {
      const size = [...channel.members.values()].length;

      if (size >= VC_LIMIT) {
        return interaction.reply({
          content: `❌ ${lobby.name} has no need for you (6/6).`,
          flags: 64
        });
      }

      resetSpectator(member.id);

      await member.voice.setChannel(channel);

      return interaction.reply({
        content: `🩸 You have pledged yourself to the ${lobby.name} (${size + 1}/6)`,
        flags: 64
      });

    } catch (err) {
      console.error(err);

      return interaction.reply({
        content: "❌ The patron has rejected you, but you can spectate the ritual instead.",
        flags: 64
      });
    }
  }

/* =========================
   WATCH LOGIC
   ========================= */

if (interaction.customId === "watch_hidden" || interaction.customId === "watch_arch") {
  const key = interaction.customId === "watch_hidden" ? "hidden" : "arch";
  const channel = getLobbyChannel(guild, key);

  try {
    // 1. Move user first (this is the real action)
    await member.voice.setChannel(channel);

    // 2. Try to mute (optional, may fail if permissions missing)
    try {
      await member.voice.setMute(true);
    } catch (e) {
      console.log("Mute failed (permissions issue)");
    }

    // 3. NOW set spectator state (important placement)
    resetSpectator(member.id);          // clear old state
    spectators[key].add(member.id);     // set new state

    // 4. Refresh UI so embed updates immediately
    await updatePanel();

    return interaction.reply({
      content: `👁 Behold, the ritual for the ${LOBBIES[key].name}`,
      flags: 64
    });

  } catch (err) {
    console.error(err);
    return interaction.reply({
      content: "❌ You are unworthy to behold the ritual.",
      flags: 64
    });
  }
} // closes WATCH IF BLOCK
}); // closes InteractionCreate

/* =========================
   LOGIN
   ========================= */

client.login(process.env.DISCORD_TOKEN);
