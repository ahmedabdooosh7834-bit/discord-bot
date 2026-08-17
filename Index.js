require('dotenv').config();
const { 
    Client, GatewayIntentBits, SlashCommandBuilder, ActionRowBuilder, 
    ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, 
    TextInputStyle, ChannelType, PermissionsBitField, EmbedBuilder 
} = require('discord.js');
const express = require('express');

// 1. خادم Keep Alive لتشغيل البوت 24/7 على Render
const app = express();
const port = process.env.PORT || 3000;

app.get('/', (req, res) => {
    res.send('Bot is running and alive!');
});

app.listen(port, () => {
    console.log(`Keep-alive server is listening on port ${port}`);
});

// 2. إعداد ديسكورد كلاينت
const client = new Client({ 
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent] 
});

const dbStock = { crunchyroll: [], steam: [] };
const activeCodes = new Map();

function generateRandomCode() {
    return Math.random().toString(36).substring(2, 8).toUpperCase();
}

client.once('ready', async () => {
    console.log(`✅ Bot is online as: ${client.user.tag}`);

    const commands = [
        new SlashCommandBuilder().setName('addservice').setDescription('Add a new service').addStringOption(o => o.setName('name').setDescription('Service name').setRequired(true)),
        new SlashCommandBuilder().setName('addstock').setDescription('Add account to stock').addStringOption(o => o.setName('service').setDescription('Service name').setRequired(true)).addStringOption(o => o.setName('item').setDescription('Account details').setRequired(true)),
        new SlashCommandBuilder().setName('stock').setDescription('View current stock'),
        new SlashCommandBuilder().setName('gen').setDescription('Generate a redemption code').addStringOption(o => o.setName('service').setDescription('Service name').setRequired(true)),
        
        new SlashCommandBuilder().setName('freepanel').setDescription('Send the Free panel'),
        new SlashCommandBuilder().setName('vippanel').setDescription('Send the VIP panel'),
        new SlashCommandBuilder().setName('boosterpanel').setDescription('Send the Booster panel')
    ];

    try {
        await client.application.commands.set(commands);
        console.log('✅ Commands registered successfully.');
    } catch (e) {
        console.error('❌ Error registering commands:', e);
    }
});

client.on('interactionCreate', async interaction => {
    if (interaction.isChatInputCommand()) {
        const { commandName } = interaction;

        if (commandName === 'addservice') {
            const name = interaction.options.getString('name').toLowerCase();
            if (dbStock[name]) return interaction.reply({ content: '❌ Service already exists.', ephemeral: true });
            dbStock[name] = [];
            await interaction.reply({ content: `✅ Service **${name}** added successfully.`, ephemeral: true });
        } 
        else if (commandName === 'addstock') {
            const service = interaction.options.getString('service').toLowerCase();
            const item = interaction.options.getString('item');
            if (!dbStock[service]) return interaction.reply({ content: '❌ Service not found. Add it first using /addservice', ephemeral: true });
            dbStock[service].push(item);
            await interaction.reply({ content: `✅ Account added to **${service}**.`, ephemeral: true });
        } 
        else if (commandName === 'stock') {
            let msg = '📦 **Current Stock:**\n';
            for (let s in dbStock) msg += `- **${s}**: ${dbStock[s].length}\n`;
            await interaction.reply({ content: msg, ephemeral: true });
        } 
        else if (commandName === 'gen') {
            const service = interaction.options.getString('service').toLowerCase();
            if (!dbStock[service] || dbStock[service].length === 0) return interaction.reply({ content: '❌ No stock available for this service.', ephemeral: true });
            const code = generateRandomCode();
            activeCodes.set(code, { service, userId: interaction.user.id });
            
            try {
                await interaction.user.send(`🎉 Your redemption code for **${service}** is: \`${code}\``);
                await interaction.reply({ content: '✅ Code sent to your DMs.', ephemeral: true });
            } catch (error) {
                await interaction.reply({ content: '❌ Please open your DMs to receive the code.', ephemeral: true });
            }
        } 
        else if (commandName === 'freepanel') {
            const embed = new EmbedBuilder().setTitle('🎁 Free Store Panel').setDescription('Welcome! Click the button below to redeem your code.').setColor(0x3498db);
            const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('btn_redeem').setLabel('Redeem Code').setEmoji('🎁').setStyle(ButtonStyle.Primary));
            await interaction.channel.send({ embeds: [embed], components: [row] });
            await interaction.reply({ content: '✅ Free panel sent.', ephemeral: true });
        }
        else if (commandName === 'vippanel') {
            const embed = new EmbedBuilder().setTitle('👑 VIP Store Panel').setDescription('Exclusive for VIP members. Click below to redeem.').setColor(0xf1c40f);
            const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('btn_redeem').setLabel('Redeem Code').setEmoji('👑').setStyle(ButtonStyle.Success));
            await interaction.channel.send({ embeds: [embed], components: [row] });
            await interaction.reply({ content: '✅ VIP panel sent.', ephemeral: true });
        }
        else if (commandName === 'boosterpanel') {
            const embed = new EmbedBuilder().setTitle('🚀 Booster Store Panel').setDescription('Thanks for supporting the server! Click below to redeem.').setColor(0xf47fff);
            const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('btn_redeem').setLabel('Redeem Code').setEmoji('🚀').setStyle(ButtonStyle.Danger));
            await interaction.channel.send({ embeds: [embed], components: [row] });
            await interaction.reply({ content: '✅ Booster panel sent.', ephemeral: true });
        }
    }

    if (interaction.isButton() && interaction.customId === 'btn_redeem') {
        const modal = new ModalBuilder().setCustomId('modal_redeem').setTitle('Redeem Order')
            .addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('code').setLabel('Enter your code').setStyle(TextInputStyle.Short).setRequired(true)));
        await interaction.showModal(modal);
    }

    if (interaction.isModalSubmit() && interaction.customId === 'modal_redeem') {
        const code = interaction.fields.getTextInputValue('code').trim();
        const data = activeCodes.get(code);

        if (!data) return interaction.reply({ content: '❌ Invalid code or already used.', ephemeral: true });
        if (data.userId !== interaction.user.id) return interaction.reply({ content: '❌ This code does not belong to your account.', ephemeral: true });
        if (dbStock[data.service].length === 0) return interaction.reply({ content: '❌ Out of stock.', ephemeral: true });

        const item = dbStock[data.service].shift();
        const chan = await interaction.guild.channels.create({
            name: `ticket-${data.service}`,
            type: ChannelType.GuildText,
            permissionOverwrites: [
                { id: interaction.guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
                { id: interaction.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages] }
            ]
        });

        activeCodes.delete(code);
        await chan.send(`Hello <@${interaction.user.id}>!\n\n📦 **Your order:**\n\`\`\`${item}\`\`\``);
        await interaction.reply({ content: `✅ Success! Check your ticket: <#${chan.id}>`, ephemeral: true });
    }
});

// 3. تسجيل الدخول بالتوكن الخاص بـ Render
client.login(process.env.TOKEN);