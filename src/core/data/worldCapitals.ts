/**
 * Compact built-in dataset of major world capitals (pure core, zero DOM/React/adapter imports).
 * Coordinates are WGS-84 approximate city-centre geodetic lat/lon in degrees (East positive).
 */

export interface WorldCapital {
  readonly id: string;
  readonly nameEn: string;
  readonly nameFa: string;
  readonly countryEn: string;
  readonly latDeg: number;
  readonly lonDeg: number;
  readonly elevationM: number;
  readonly region: 'asia' | 'europe' | 'africa' | 'americas' | 'oceania';
}

export const WORLD_CAPITALS: readonly WorldCapital[] = [
  // Asia & Middle East
  { id: 'tehran', nameEn: 'Tehran', nameFa: 'تهران', countryEn: 'Iran', latDeg: 35.6892, lonDeg: 51.389, elevationM: 1190, region: 'asia' },
  { id: 'tokyo', nameEn: 'Tokyo', nameFa: 'توکیو', countryEn: 'Japan', latDeg: 35.6762, lonDeg: 139.6503, elevationM: 40, region: 'asia' },
  { id: 'beijing', nameEn: 'Beijing', nameFa: 'پکن', countryEn: 'China', latDeg: 39.9042, lonDeg: 116.4074, elevationM: 44, region: 'asia' },
  { id: 'seoul', nameEn: 'Seoul', nameFa: 'سئول', countryEn: 'South Korea', latDeg: 37.5665, lonDeg: 126.978, elevationM: 38, region: 'asia' },
  { id: 'new-delhi', nameEn: 'New Delhi', nameFa: 'دهلی نو', countryEn: 'India', latDeg: 28.6139, lonDeg: 77.209, elevationM: 216, region: 'asia' },
  { id: 'islamabad', nameEn: 'Islamabad', nameFa: 'اسلام‌آباد', countryEn: 'Pakistan', latDeg: 33.6844, lonDeg: 73.0479, elevationM: 507, region: 'asia' },
  { id: 'kabul', nameEn: 'Kabul', nameFa: 'کابل', countryEn: 'Afghanistan', latDeg: 34.5553, lonDeg: 69.2075, elevationM: 1791, region: 'asia' },
  { id: 'ankara', nameEn: 'Ankara', nameFa: 'آنکارا', countryEn: 'Turkey', latDeg: 39.9334, lonDeg: 32.8597, elevationM: 938, region: 'asia' },
  { id: 'baghdad', nameEn: 'Baghdad', nameFa: 'بغداد', countryEn: 'Iraq', latDeg: 33.3152, lonDeg: 44.3661, elevationM: 34, region: 'asia' },
  { id: 'riyadh', nameEn: 'Riyadh', nameFa: 'ریاض', countryEn: 'Saudi Arabia', latDeg: 24.7136, lonDeg: 46.6753, elevationM: 612, region: 'asia' },
  { id: 'doha', nameEn: 'Doha', nameFa: 'دوحه', countryEn: 'Qatar', latDeg: 25.2854, lonDeg: 51.531, elevationM: 10, region: 'asia' },
  { id: 'abu-dhabi', nameEn: 'Abu Dhabi', nameFa: 'ابوظبی', countryEn: 'UAE', latDeg: 24.4539, lonDeg: 54.3773, elevationM: 6, region: 'asia' },
  { id: 'muscat', nameEn: 'Muscat', nameFa: 'مسقط', countryEn: 'Oman', latDeg: 23.588, lonDeg: 58.3829, elevationM: 14, region: 'asia' },
  { id: 'baku', nameEn: 'Baku', nameFa: 'باکو', countryEn: 'Azerbaijan', latDeg: 40.4093, lonDeg: 49.8671, elevationM: -28, region: 'asia' },
  { id: 'yerevan', nameEn: 'Yerevan', nameFa: 'ایروان', countryEn: 'Armenia', latDeg: 40.1792, lonDeg: 44.4991, elevationM: 989, region: 'asia' },
  { id: 'tbilisi', nameEn: 'Tbilisi', nameFa: 'تفلیس', countryEn: 'Georgia', latDeg: 41.7151, lonDeg: 44.8271, elevationM: 490, region: 'asia' },
  { id: 'tashkent', nameEn: 'Tashkent', nameFa: 'تاشکند', countryEn: 'Uzbekistan', latDeg: 41.2995, lonDeg: 69.2401, elevationM: 455, region: 'asia' },
  { id: 'astana', nameEn: 'Astana', nameFa: 'آستانه', countryEn: 'Kazakhstan', latDeg: 51.1694, lonDeg: 71.4491, elevationM: 347, region: 'asia' },
  { id: 'bangkok', nameEn: 'Bangkok', nameFa: 'بانکوک', countryEn: 'Thailand', latDeg: 13.7563, lonDeg: 100.5018, elevationM: 2, region: 'asia' },
  { id: 'hanoi', nameEn: 'Hanoi', nameFa: 'هانوی', countryEn: 'Vietnam', latDeg: 21.0278, lonDeg: 105.8342, elevationM: 10, region: 'asia' },
  { id: 'kuala-lumpur', nameEn: 'Kuala Lumpur', nameFa: 'کوالالامپور', countryEn: 'Malaysia', latDeg: 3.139, lonDeg: 101.6869, elevationM: 22, region: 'asia' },
  { id: 'singapore', nameEn: 'Singapore', nameFa: 'سنگاپور', countryEn: 'Singapore', latDeg: 1.3521, lonDeg: 103.8198, elevationM: 15, region: 'asia' },
  { id: 'jakarta', nameEn: 'Jakarta', nameFa: 'جاکارتا', countryEn: 'Indonesia', latDeg: -6.2088, lonDeg: 106.8456, elevationM: 8, region: 'asia' },
  { id: 'manila', nameEn: 'Manila', nameFa: 'مانیل', countryEn: 'Philippines', latDeg: 14.5995, lonDeg: 120.9842, elevationM: 16, region: 'asia' },
  // Europe
  { id: 'london', nameEn: 'London', nameFa: 'لندن', countryEn: 'United Kingdom', latDeg: 51.5074, lonDeg: -0.1278, elevationM: 11, region: 'europe' },
  { id: 'paris', nameEn: 'Paris', nameFa: 'پاریس', countryEn: 'France', latDeg: 48.8566, lonDeg: 2.3522, elevationM: 35, region: 'europe' },
  { id: 'berlin', nameEn: 'Berlin', nameFa: 'برلین', countryEn: 'Germany', latDeg: 52.52, lonDeg: 13.405, elevationM: 34, region: 'europe' },
  { id: 'madrid', nameEn: 'Madrid', nameFa: 'مادرید', countryEn: 'Spain', latDeg: 40.4168, lonDeg: -3.7038, elevationM: 667, region: 'europe' },
  { id: 'lisbon', nameEn: 'Lisbon', nameFa: 'لیسبون', countryEn: 'Portugal', latDeg: 38.7223, lonDeg: -9.1393, elevationM: 2, region: 'europe' },
  { id: 'rome', nameEn: 'Rome', nameFa: 'رم', countryEn: 'Italy', latDeg: 41.9028, lonDeg: 12.4964, elevationM: 21, region: 'europe' },
  { id: 'athens', nameEn: 'Athens', nameFa: 'آتن', countryEn: 'Greece', latDeg: 37.9838, lonDeg: 23.7275, elevationM: 70, region: 'europe' },
  { id: 'vienna', nameEn: 'Vienna', nameFa: 'وین', countryEn: 'Austria', latDeg: 48.2082, lonDeg: 16.3738, elevationM: 171, region: 'europe' },
  { id: 'bern', nameEn: 'Bern', nameFa: 'برن', countryEn: 'Switzerland', latDeg: 46.948, lonDeg: 7.4474, elevationM: 540, region: 'europe' },
  { id: 'amsterdam', nameEn: 'Amsterdam', nameFa: 'آمستردام', countryEn: 'Netherlands', latDeg: 52.3676, lonDeg: 4.9041, elevationM: -2, region: 'europe' },
  { id: 'brussels', nameEn: 'Brussels', nameFa: 'بروکسل', countryEn: 'Belgium', latDeg: 50.8503, lonDeg: 4.3517, elevationM: 13, region: 'europe' },
  { id: 'dublin', nameEn: 'Dublin', nameFa: 'دوبلین', countryEn: 'Ireland', latDeg: 53.3498, lonDeg: -6.2603, elevationM: 20, region: 'europe' },
  { id: 'prague', nameEn: 'Prague', nameFa: 'پراگ', countryEn: 'Czechia', latDeg: 50.0755, lonDeg: 14.4378, elevationM: 235, region: 'europe' },
  { id: 'warsaw', nameEn: 'Warsaw', nameFa: 'ورشو', countryEn: 'Poland', latDeg: 52.2297, lonDeg: 21.0122, elevationM: 100, region: 'europe' },
  { id: 'budapest', nameEn: 'Budapest', nameFa: 'بوداپست', countryEn: 'Hungary', latDeg: 47.4979, lonDeg: 19.0402, elevationM: 102, region: 'europe' },
  { id: 'bucharest', nameEn: 'Bucharest', nameFa: 'بخارست', countryEn: 'Romania', latDeg: 44.4268, lonDeg: 26.1025, elevationM: 70, region: 'europe' },
  { id: 'kyiv', nameEn: 'Kyiv', nameFa: 'کی‌یف', countryEn: 'Ukraine', latDeg: 50.4501, lonDeg: 30.5234, elevationM: 179, region: 'europe' },
  { id: 'moscow', nameEn: 'Moscow', nameFa: 'مسکو', countryEn: 'Russia', latDeg: 55.7558, lonDeg: 37.6173, elevationM: 156, region: 'europe' },
  { id: 'stockholm', nameEn: 'Stockholm', nameFa: 'استکهلم', countryEn: 'Sweden', latDeg: 59.3293, lonDeg: 18.0686, elevationM: 28, region: 'europe' },
  { id: 'oslo', nameEn: 'Oslo', nameFa: 'اسلو', countryEn: 'Norway', latDeg: 59.9139, lonDeg: 10.7522, elevationM: 23, region: 'europe' },
  { id: 'helsinki', nameEn: 'Helsinki', nameFa: 'هلسینکی', countryEn: 'Finland', latDeg: 60.1699, lonDeg: 24.9384, elevationM: 17, region: 'europe' },
  { id: 'copenhagen', nameEn: 'Copenhagen', nameFa: 'کپنهاگ', countryEn: 'Denmark', latDeg: 55.6761, lonDeg: 12.5683, elevationM: 14, region: 'europe' },
  { id: 'reykjavik', nameEn: 'Reykjavik', nameFa: 'ریکیاویک', countryEn: 'Iceland', latDeg: 64.1466, lonDeg: -21.9426, elevationM: 14, region: 'europe' },
  // Africa
  { id: 'cairo', nameEn: 'Cairo', nameFa: 'قاهره', countryEn: 'Egypt', latDeg: 30.0444, lonDeg: 31.2357, elevationM: 23, region: 'africa' },
  { id: 'algiers', nameEn: 'Algiers', nameFa: 'الجزیره', countryEn: 'Algeria', latDeg: 36.7538, lonDeg: 3.0588, elevationM: 50, region: 'africa' },
  { id: 'rabat', nameEn: 'Rabat', nameFa: 'رباط', countryEn: 'Morocco', latDeg: 34.0209, lonDeg: -6.8416, elevationM: 75, region: 'africa' },
  { id: 'addis-ababa', nameEn: 'Addis Ababa', nameFa: 'آدیس‌آبابا', countryEn: 'Ethiopia', latDeg: 8.9806, lonDeg: 38.7578, elevationM: 2355, region: 'africa' },
  { id: 'nairobi', nameEn: 'Nairobi', nameFa: 'نایروبی', countryEn: 'Kenya', latDeg: -1.2921, lonDeg: 36.8219, elevationM: 1795, region: 'africa' },
  { id: 'accra', nameEn: 'Accra', nameFa: 'آکرا', countryEn: 'Ghana', latDeg: 5.6037, lonDeg: -0.187, elevationM: 61, region: 'africa' },
  { id: 'abuja', nameEn: 'Abuja', nameFa: 'آبوجا', countryEn: 'Nigeria', latDeg: 9.0765, lonDeg: 7.3986, elevationM: 476, region: 'africa' },
  { id: 'pretoria', nameEn: 'Pretoria', nameFa: 'پرتوریا', countryEn: 'South Africa', latDeg: -25.7479, lonDeg: 28.2293, elevationM: 1339, region: 'africa' },
  // Americas
  { id: 'washington-dc', nameEn: 'Washington, D.C.', nameFa: 'واشینگتن دی‌سی', countryEn: 'United States', latDeg: 38.9072, lonDeg: -77.0369, elevationM: 12, region: 'americas' },
  { id: 'ottawa', nameEn: 'Ottawa', nameFa: 'اتاوا', countryEn: 'Canada', latDeg: 45.4215, lonDeg: -75.6972, elevationM: 70, region: 'americas' },
  { id: 'mexico-city', nameEn: 'Mexico City', nameFa: 'مکزیکوسیتی', countryEn: 'Mexico', latDeg: 19.4326, lonDeg: -99.1332, elevationM: 2240, region: 'americas' },
  { id: 'havana', nameEn: 'Havana', nameFa: 'هاوانا', countryEn: 'Cuba', latDeg: 23.1136, lonDeg: -82.3666, elevationM: 59, region: 'americas' },
  { id: 'bogota', nameEn: 'Bogota', nameFa: 'بوگوتا', countryEn: 'Colombia', latDeg: 4.711, lonDeg: -74.0721, elevationM: 2640, region: 'americas' },
  { id: 'caracas', nameEn: 'Caracas', nameFa: 'کاراکاس', countryEn: 'Venezuela', latDeg: 10.4806, lonDeg: -66.9036, elevationM: 900, region: 'americas' },
  { id: 'lima', nameEn: 'Lima', nameFa: 'لیما', countryEn: 'Peru', latDeg: -12.0464, lonDeg: -77.0428, elevationM: 154, region: 'americas' },
  { id: 'brasilia', nameEn: 'Brasilia', nameFa: 'برازیلیا', countryEn: 'Brazil', latDeg: -15.8267, lonDeg: -47.9218, elevationM: 1172, region: 'americas' },
  { id: 'buenos-aires', nameEn: 'Buenos Aires', nameFa: 'بوئنوس آیرس', countryEn: 'Argentina', latDeg: -34.6037, lonDeg: -58.3816, elevationM: 25, region: 'americas' },
  { id: 'santiago', nameEn: 'Santiago', nameFa: 'سانتیاگو', countryEn: 'Chile', latDeg: -33.4489, lonDeg: -70.6693, elevationM: 570, region: 'americas' },
  // Oceania
  { id: 'canberra', nameEn: 'Canberra', nameFa: 'کانبرا', countryEn: 'Australia', latDeg: -35.2809, lonDeg: 149.13, elevationM: 577, region: 'oceania' },
  { id: 'wellington', nameEn: 'Wellington', nameFa: 'ولینگتون', countryEn: 'New Zealand', latDeg: -41.2865, lonDeg: 174.7762, elevationM: 12, region: 'oceania' },
];
