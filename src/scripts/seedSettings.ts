/**
 * Site Settings Seeder Script
 *
 * এই script টি ডাটাবেজের site settings doc-কে Extrain Skills এর তথ্য দিয়ে
 * তৈরি/আপডেট করে। নতুন install এ schema default থেকেই ভ্যালু আসবে, কিন্তু
 * আগে থেকে একটা settings doc থাকলে এটা চালিয়ে সেটা আপডেট করতে হবে।
 *
 * Usage: npm run seed:settings
 *        বা: npx ts-node src/scripts/seedSettings.ts
 *
 * Settings গুলো admin dashboard থেকে যেকোনো সময় পরিবর্তন করা যাবে (dynamic)।
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { Settings } from '../app/modules/settings/settings.model';

// Load environment variables
dotenv.config({ path: path.join(process.cwd(), '.env') });

// Default brand / contact / address values for Extrain Skills
const DEFAULT_SETTINGS = {
    // Brand / Identity
    brandName: 'Extrain Skills',
    brandNameBn: 'এক্সট্রেইন স্কিলস',
    websiteUrl: 'https://extrainweb.com',

    // Hero
    heroAcademyName: 'Extrain Skills',
    heroAcademyNameBn: 'এক্সট্রেইন স্কিলস',
    heroDescription:
        'Welcome to Extrain Skills — transforming your business into a trusted brand with premium, high-converting websites and secure web engineering.',
    heroDescriptionBn:
        'এক্সট্রেইন স্কিলস-এ স্বাগতম — প্রিমিয়াম, হাই-কনভার্টিং ওয়েবসাইট এবং নিরাপদ ওয়েব ইঞ্জিনিয়ারিংয়ের মাধ্যমে আপনার ব্যবসাকে একটি বিশ্বস্ত ব্র্যান্ডে রূপান্তর করি।',

    // Contact
    phoneNumber: '+880 1711-946614',
    whatsappNumber: '8801711946614',
    email: 'info.exrainweb@gmail.com',
    address: 'House 25, Road - 11, DIT Project, Marul Badda, Badda, Dhaka, Bangladesh',
    addressBn: 'বাড়ি ২৫, রোড - ১১, ডিআইটি প্রজেক্ট, মেরুল বাড্ডা, বাড্ডা, ঢাকা',

    // Social
    facebookUrl: 'https://www.facebook.com/extrainweb',
    youtubeUrl: 'https://extrainweb.com',
    linkedinUrl: 'https://extrainweb.com',
};

async function seedSettings() {
    try {
        const dbUrl = process.env.DATABASE_URL;
        if (!dbUrl) {
            throw new Error('DATABASE_URL is not defined in environment variables');
        }

        console.log('🔌 Connecting to database...');
        await mongoose.connect(dbUrl);
        console.log('✅ Database connected successfully');

        const existing = await Settings.findOne({});

        if (existing) {
            await Settings.findByIdAndUpdate(existing._id, DEFAULT_SETTINGS, { new: true });
            console.log('♻️  Existing site settings updated with Extrain Skills info.');
        } else {
            await Settings.create(DEFAULT_SETTINGS);
            console.log('🆕 Site settings created with Extrain Skills info.');
        }

        console.log('🎉 Settings seed completed.');
    } catch (error) {
        console.error('❌ Settings seed failed:', error);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
        console.log('🔌 Database disconnected.');
    }
}

seedSettings();
