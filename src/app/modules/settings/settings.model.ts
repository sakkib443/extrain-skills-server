import { Schema, model } from 'mongoose';
import { ISiteSettings } from './settings.interface';

const settingsSchema = new Schema<ISiteSettings>(
    {
        // Brand / Identity
        brandName: { type: String, default: 'Extrain Skills' },
        brandNameBn: { type: String, default: 'এক্সট্রেইন স্কিলস' },
        websiteUrl: { type: String, default: 'https://extrainweb.com' },

        // Hero Section - English
        heroBadge: { type: String, default: '🎓 A Leading Platform for Skills Development' },
        heroHeading1: { type: String, default: 'Transform Your' },
        heroHeading2: { type: String, default: 'Career Path' },
        heroHeadingWith: { type: String, default: 'with' },
        heroAcademyName: { type: String, default: 'Extrain Skills' },
        heroDescription: { type: String, default: 'Welcome to Extrain Skills — transforming your business into a trusted brand with premium, high-converting websites and secure web engineering.' },

        // Hero Section - Bengali
        heroBadgeBn: { type: String, default: '🎓 দক্ষতা উন্নয়নের একটি অগ্রণী প্ল্যাটফর্ম' },
        heroHeading1Bn: { type: String, default: 'আপনার ক্যারিয়ার' },
        heroHeading2Bn: { type: String, default: 'রূপান্তর করুন' },
        heroHeadingWithBn: { type: String, default: 'সাথে' },
        heroAcademyNameBn: { type: String, default: 'এক্সট্রেইন স্কিলস' },
        heroDescriptionBn: { type: String, default: 'এক্সট্রেইন স্কিলস-এ স্বাগতম — প্রিমিয়াম, হাই-কনভার্টিং ওয়েবসাইট এবং নিরাপদ ওয়েব ইঞ্জিনিয়ারিংয়ের মাধ্যমে আপনার ব্যবসাকে একটি বিশ্বস্ত ব্র্যান্ডে রূপান্তর করি।' },

        // Contact Information
        phoneNumber: { type: String, default: '+880 1711-946614' },
        whatsappNumber: { type: String, default: '8801711946614' },
        email: { type: String, default: 'info.exrainweb@gmail.com' },
        address: { type: String, default: 'House 25, Road - 11, DIT Project, Marul Badda, Badda, Dhaka, Bangladesh' },
        addressBn: { type: String, default: 'বাড়ি ২৫, রোড - ১১, ডিআইটি প্রজেক্ট, মেরুল বাড্ডা, বাড্ডা, ঢাকা' },

        // Social Links
        facebookUrl: { type: String, default: 'https://www.facebook.com/extrainweb' },
        youtubeUrl: { type: String, default: 'https://extrainweb.com' },
        linkedinUrl: { type: String, default: 'https://extrainweb.com' },
    },
    { timestamps: true }
);

export const Settings = model<ISiteSettings>('Settings', settingsSchema);
