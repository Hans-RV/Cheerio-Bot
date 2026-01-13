// index.js - Cheerio Universal Welcome Bot
require("dotenv").config();
const { Client, GatewayIntentBits, AttachmentBuilder, Events, REST, Routes, SlashCommandBuilder } = require("discord.js");
const { createCanvas, loadImage, GlobalFonts } = require("@napi-rs/canvas");
const express = require("express");
const path = require("path");
const fs = require("fs");
const https = require("https");

// === Configuration ===
const BACKGROUND_URL = "https://i.imgur.com/YourBackgroundHere.png"; // Replace with your 960x350 background
const CARD_WIDTH = 960;
const CARD_HEIGHT = 350;
const FONT_PATH = path.join(__dirname, "Chewy-Regular.ttf");
const FONT_URL = "https://cdn.jsdelivr.net/gh/AlteeJunior/Fonts/Chewy-Regular.ttf";

// === Download and Register Chewy Font ===
async function setupFont() {
  // Check if font file already exists
  if (fs.existsSync(FONT_PATH)) {
    GlobalFonts.registerFromPath(FONT_PATH, "Chewy");
    console.log("✅ Chewy font loaded from disk");
    return;
  }

  // Download font if not exists
  return new Promise((resolve, reject) => {
    console.log("⏳ Downloading Chewy font...");
    const file = fs.createWriteStream(FONT_PATH);
    https.get(FONT_URL, (response) => {
      if (response.statusCode === 301 || response.statusCode === 302) {
        // Handle redirect
        https.get(response.headers.location, (res) => {
          res.pipe(file);
          file.on("finish", () => {
            file.close();
            GlobalFonts.registerFromPath(FONT_PATH, "Chewy");
            console.log("✅ Chewy font downloaded and registered");
            resolve();
          });
        }).on("error", reject);
      } else {
        response.pipe(file);
        file.on("finish", () => {
          file.close();
          GlobalFonts.registerFromPath(FONT_PATH, "Chewy");
          console.log("✅ Chewy font downloaded and registered");
          resolve();
        });
      }
    }).on("error", (err) => {
      fs.unlink(FONT_PATH, () => {}); // Delete partial file
      console.log("⚠️ Could not download Chewy font, using fallback");
      resolve(); // Continue without custom font
    });
  });
}

// === Express Keep-Alive Server ===
const app = express();
app.get("/", (req, res) => res.send("🌍 Cheerio Bot is running globally!"));
app.listen(process.env.PORT || 3000, () =>
  console.log("✅ Keep-alive server ready.")
);

// === Discord Client Setup ===
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

client.once(Events.ClientReady, () => {
  console.log(`🤖 Logged in as ${client.user.tag}`);
  client.user.setActivity("Welcoming new members 🎉");
});

// === Generate Welcome Card ===
async function generateWelcomeCard(username, serverName) {
  const canvas = createCanvas(CARD_WIDTH, CARD_HEIGHT);
  const ctx = canvas.getContext("2d");

  // Load and draw background
  try {
    const background = await loadImage(BACKGROUND_URL);
    ctx.drawImage(background, 0, 0, CARD_WIDTH, CARD_HEIGHT);
  } catch (err) {
    // Fallback: gradient background if external image fails
    const gradient = ctx.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
    gradient.addColorStop(0, "#667eea");
    gradient.addColorStop(1, "#764ba2");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
    console.log("⚠️ Using fallback gradient background");
  }

  // Set text properties
  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "center";

  // Title: "WELCOME 🎉" - 48px Chewy
  ctx.font = "48px Chewy";
  ctx.fillText("WELCOME 🎉", CARD_WIDTH / 2, 100);

  // Username - 36px Chewy
  ctx.font = "36px Chewy";
  ctx.fillText(username, CARD_WIDTH / 2, 180);

  // Message: "Welcome to SERVERNAME!" - 28px Chewy
  ctx.font = "28px Chewy";
  ctx.fillText(`Welcome to ${serverName}!`, CARD_WIDTH / 2, 260);

  return canvas.toBuffer("image/png");
}

// === Welcome Message Handler ===
client.on("guildMemberAdd", async (member) => {
  try {
    // Find welcome channel automatically
    let channel =
      member.guild.systemChannel ||
      member.guild.channels.cache.find(
        (ch) =>
          ch.type === 0 && // text channel
          ch.permissionsFor(member.guild.members.me).has("SendMessages")
      );

    if (!channel) {
      console.log(`⚠️ No suitable welcome channel found in ${member.guild.name}`);
      return;
    }

    // Generate custom welcome card
    const cardBuffer = await generateWelcomeCard(
      member.user.username,
      member.guild.name
    );
    const attachment = new AttachmentBuilder(cardBuffer, { name: "welcome.png" });

    // Send ONLY the image - no embed, no text
    await channel.send({ files: [attachment] });
    console.log(`✅ Sent welcome image in ${member.guild.name}`);
  } catch (err) {
    console.error("❌ Error sending welcome message:", err);
  }
});

// === /hello Slash Command Handler ===
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  
  if (interaction.commandName === "hello") {
    await interaction.reply(`👋 Hey ${interaction.user.displayName}! I'm Cheerio — here to welcome your community 🪩`);
  }
  
  // /test command - Preview welcome card
  if (interaction.commandName === "test") {
    await interaction.deferReply();
    try {
      const cardBuffer = await generateWelcomeCard(
        interaction.user.username,
        interaction.guild.name
      );
      const attachment = new AttachmentBuilder(cardBuffer, { name: "welcome-preview.png" });
      await interaction.editReply({ content: "🎨 **Welcome Card Preview:**", files: [attachment] });
    } catch (err) {
      await interaction.editReply("❌ Error generating preview: " + err.message);
    }
  }
});

// === Register Slash Commands ===
async function registerCommands() {
  const commands = [
    new SlashCommandBuilder()
      .setName("hello")
      .setDescription("Say hello to Cheerio!"),
    new SlashCommandBuilder()
      .setName("test")
      .setDescription("Preview the welcome card with your name")
  ].map(command => command.toJSON());

  const rest = new REST({ version: "10" }).setToken(process.env.TOKEN);

  try {
    console.log("⏳ Registering slash commands...");
    
    // Register globally (can take up to 1 hour)
    await rest.put(
      Routes.applicationCommands(client.user.id),
      { body: commands }
    );
    
    // Also register to all guilds instantly
    for (const guild of client.guilds.cache.values()) {
      await rest.put(
        Routes.applicationGuildCommands(client.user.id, guild.id),
        { body: commands }
      );
      console.log(`✅ Commands registered in: ${guild.name}`);
    }
    
    console.log("✅ Slash commands registered!");
  } catch (error) {
    console.error("❌ Error registering commands:", error);
  }
}

// === Start Bot ===
(async () => {
  await setupFont();
  await client.login(process.env.TOKEN);
  await registerCommands();
})();
