// Usage:
//   node scripts/makeAdmin.js you@example.com           -> make that user an admin
//   node scripts/makeAdmin.js you@example.com --remove  -> back to a normal user
const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../src/models/User');

(async () => {
    const email = (process.argv[2] || '').trim().toLowerCase();
    const remove = process.argv.includes('--remove');
    if (!email) {
        console.error('Usage: node scripts/makeAdmin.js <email> [--remove]');
        process.exit(1);
    }
    try {
        await mongoose.connect(process.env.MONGO_URI);
        const user = await User.findOne({ email });
        if (!user) {
            console.error(`No user found with email ${email}. Sign up and verify that email first.`);
            process.exit(1);
        }
        user.role = remove ? 'user' : 'admin';
        await user.save({ validateModifiedOnly: true });
        console.log(`${email} is now: ${user.role}`);
    } catch (e) {
        console.error('Failed:', e.message);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
})();
