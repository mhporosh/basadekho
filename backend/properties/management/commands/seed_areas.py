"""Load Bangladesh's divisions and districts, plus thanas and areas for the big cities.

Run again any time: existing rows are kept. Add more thanas/areas from admin.
"""
from django.core.management.base import BaseCommand
from django.db import transaction

from properties.models import Area

# division: (bn, {district_en: (district_bn, {thana_en: (thana_bn, [(area_en, area_bn), ...])})})
DATA = {
    "Dhaka": ("ঢাকা", {
        "Dhaka": ("ঢাকা", {
            "Mirpur": ("মিরপুর", [("Mirpur 1", "মিরপুর ১"), ("Mirpur 2", "মিরপুর ২"), ("Mirpur 10", "মিরপুর ১০"),
                                  ("Mirpur 11", "মিরপুর ১১"), ("Mirpur 12", "মিরপুর ১২"), ("Pallabi", "পল্লবী")]),
            "Mohammadpur": ("মোহাম্মদপুর", [("Shyamoli", "শ্যামলী"), ("Adabor", "আদাবর"), ("Ring Road", "রিং রোড"),
                                           ("Japan Garden City", "জাপান গার্ডেন সিটি")]),
            "Dhanmondi": ("ধানমন্ডি", [("Dhanmondi 27", "ধানমন্ডি ২৭"), ("Jigatola", "জিগাতলা"),
                                       ("Kalabagan", "কলাবাগান"), ("Shankar", "শংকর")]),
            "Gulshan": ("গুলশান", [("Gulshan 1", "গুলশান ১"), ("Gulshan 2", "গুলশান ২"), ("Niketan", "নিকেতন")]),
            "Badda": ("বাড্ডা", [("Merul Badda", "মেরুল বাড্ডা"), ("Uttar Badda", "উত্তর বাড্ডা"),
                                 ("Aftabnagar", "আফতাবনগর")]),
            "Bashundhara": ("ভাটারা", [("Bashundhara R/A", "বসুন্ধরা আ/এ"), ("Nadda", "নদ্দা")]),
            "Uttara": ("উত্তরা", [("Sector 4", "সেক্টর ৪"), ("Sector 7", "সেক্টর ৭"), ("Sector 10", "সেক্টর ১০"),
                                  ("Sector 13", "সেক্টর ১৩")]),
            "Tejgaon": ("তেজগাঁও", [("Farmgate", "ফার্মগেট"), ("Tejkunipara", "তেজকুনিপাড়া")]),
            "Ramna": ("রমনা", [("Moghbazar", "মগবাজার"), ("Eskaton", "ইস্কাটন"), ("Siddheswari", "সিদ্ধেশ্বরী")]),
            "Khilgaon": ("খিলগাঁও", [("Khilgaon", "খিলগাঁও"), ("Taltola", "তালতলা"), ("Goran", "গোড়ান")]),
            "Rampura": ("রামপুরা", [("Banasree", "বনশ্রী"), ("Rampura", "রামপুরা")]),
            "Lalbagh": ("লালবাগ", [("Lalbagh", "লালবাগ"), ("Azimpur", "আজিমপুর")]),
            "Jatrabari": ("যাত্রাবাড়ী", [("Jatrabari", "যাত্রাবাড়ী"), ("Shonir Akhra", "শনির আখড়া")]),
        }),
        "Gazipur": ("গাজীপুর", {"Tongi": ("টঙ্গী", []), "Gazipur Sadar": ("গাজীপুর সদর", [])}),
        "Narayanganj": ("নারায়ণগঞ্জ", {"Narayanganj Sadar": ("নারায়ণগঞ্জ সদর", []), "Fatullah": ("ফতুল্লা", [])}),
        "Narsingdi": ("নরসিংদী", {}), "Manikganj": ("মানিকগঞ্জ", {}), "Munshiganj": ("মুন্সীগঞ্জ", {}),
        "Tangail": ("টাঙ্গাইল", {}), "Kishoreganj": ("কিশোরগঞ্জ", {}), "Faridpur": ("ফরিদপুর", {}),
        "Gopalganj": ("গোপালগঞ্জ", {}), "Madaripur": ("মাদারীপুর", {}), "Rajbari": ("রাজবাড়ী", {}),
        "Shariatpur": ("শরীয়তপুর", {}),
    }),
    "Chattogram": ("চট্টগ্রাম", {
        "Chattogram": ("চট্টগ্রাম", {
            "Panchlaish": ("পাঁচলাইশ", [("GEC", "জিইসি"), ("Nasirabad", "নাসিরাবাদ"), ("Muradpur", "মুরাদপুর")]),
            "Kotwali": ("কোতোয়ালী", [("Anderkilla", "আন্দরকিল্লা"), ("Jamal Khan", "জামাল খান")]),
            "Khulshi": ("খুলশী", [("Khulshi", "খুলশী")]),
            "Halishahar": ("হালিশহর", [("Halishahar", "হালিশহর")]),
            "Chandgaon": ("চান্দগাঁও", [("Chandgaon R/A", "চান্দগাঁও আ/এ")]),
        }),
        "Cox's Bazar": ("কক্সবাজার", {}), "Cumilla": ("কুমিল্লা", {}), "Feni": ("ফেনী", {}),
        "Noakhali": ("নোয়াখালী", {}), "Lakshmipur": ("লক্ষ্মীপুর", {}), "Chandpur": ("চাঁদপুর", {}),
        "Brahmanbaria": ("ব্রাহ্মণবাড়িয়া", {}), "Rangamati": ("রাঙ্গামাটি", {}), "Khagrachhari": ("খাগড়াছড়ি", {}),
        "Bandarban": ("বান্দরবান", {}),
    }),
    "Rajshahi": ("রাজশাহী", {
        "Rajshahi": ("রাজশাহী", {"Boalia": ("বোয়ালিয়া", [("Shaheb Bazar", "সাহেব বাজার")]),
                                 "Motihar": ("মতিহার", [("Binodpur", "বিনোদপুর")])}),
        "Bogura": ("বগুড়া", {}), "Pabna": ("পাবনা", {}), "Sirajganj": ("সিরাজগঞ্জ", {}), "Natore": ("নাটোর", {}),
        "Naogaon": ("নওগাঁ", {}), "Chapainawabganj": ("চাঁপাইনবাবগঞ্জ", {}), "Joypurhat": ("জয়পুরহাট", {}),
    }),
    "Khulna": ("খুলনা", {
        "Khulna": ("খুলনা", {"Sonadanga": ("সোনাডাঙ্গা", [("Sonadanga R/A", "সোনাডাঙ্গা আ/এ")]),
                             "Khalishpur": ("খালিশপুর", [])}),
        "Jashore": ("যশোর", {}), "Satkhira": ("সাতক্ষীরা", {}), "Bagerhat": ("বাগেরহাট", {}),
        "Kushtia": ("কুষ্টিয়া", {}), "Jhenaidah": ("ঝিনাইদহ", {}), "Magura": ("মাগুরা", {}),
        "Narail": ("নড়াইল", {}), "Chuadanga": ("চুয়াডাঙ্গা", {}), "Meherpur": ("মেহেরপুর", {}),
    }),
    "Barishal": ("বরিশাল", {
        "Barishal": ("বরিশাল", {"Kotwali": ("কোতোয়ালী", [("Nathullabad", "নথুল্লাবাদ")])}),
        "Patuakhali": ("পটুয়াখালী", {}), "Bhola": ("ভোলা", {}), "Pirojpur": ("পিরোজপুর", {}),
        "Barguna": ("বরগুনা", {}), "Jhalokathi": ("ঝালকাঠি", {}),
    }),
    "Sylhet": ("সিলেট", {
        "Sylhet": ("সিলেট", {"Kotwali": ("কোতোয়ালী", [("Zindabazar", "জিন্দাবাজার"), ("Amberkhana", "আম্বরখানা"),
                                                     ("Shibganj", "শিবগঞ্জ")])}),
        "Moulvibazar": ("মৌলভীবাজার", {}), "Habiganj": ("হবিগঞ্জ", {}), "Sunamganj": ("সুনামগঞ্জ", {}),
    }),
    "Rangpur": ("রংপুর", {
        "Rangpur": ("রংপুর", {"Kotwali": ("কোতোয়ালী", [("Jahaj Company More", "জাহাজ কোম্পানি মোড়")])}),
        "Dinajpur": ("দিনাজপুর", {}), "Kurigram": ("কুড়িগ্রাম", {}), "Gaibandha": ("গাইবান্ধা", {}),
        "Nilphamari": ("নীলফামারী", {}), "Lalmonirhat": ("লালমনিরহাট", {}), "Thakurgaon": ("ঠাকুরগাঁও", {}),
        "Panchagarh": ("পঞ্চগড়", {}),
    }),
    "Mymensingh": ("ময়মনসিংহ", {
        "Mymensingh": ("ময়মনসিংহ", {"Kotwali": ("কোতোয়ালী", [("Ganginarpar", "গাঙ্গিনারপাড়")])}),
        "Jamalpur": ("জামালপুর", {}), "Netrokona": ("নেত্রকোনা", {}), "Sherpur": ("শেরপুর", {}),
    }),
}


def upsert(parent, level, en, bn):
    obj, _ = Area.objects.get_or_create(parent=parent, name_en=en, defaults={"name_bn": bn, "level": level})
    return obj


class Command(BaseCommand):
    help = "বিভাগ, জেলা, থানা ও এলাকার তালিকা যোগ করে"

    @transaction.atomic
    def handle(self, *args, **opts):
        before = Area.objects.count()
        for div_en, (div_bn, districts) in DATA.items():
            div = upsert(None, Area.Level.DIVISION, div_en, div_bn)
            for dist_en, (dist_bn, thanas) in districts.items():
                dist = upsert(div, Area.Level.DISTRICT, dist_en, dist_bn)
                for thana_en, (thana_bn, areas) in thanas.items():
                    thana = upsert(dist, Area.Level.THANA, thana_en, thana_bn)
                    for area_en, area_bn in areas:
                        upsert(thana, Area.Level.AREA, area_en, area_bn)
        self.stdout.write(self.style.SUCCESS(f"Areas: {Area.objects.count()} (নতুন {Area.objects.count() - before})"))
