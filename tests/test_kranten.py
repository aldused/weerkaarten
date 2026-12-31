import copy
from datetime import datetime
import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('kranten', ROOT / 'scripts/kranten_update.py')
k = importlib.util.module_from_spec(spec)
spec.loader.exec_module(k)


def source_html(day='12 september 2026', start='Morgen'):
    return f'''<p>Geplaats op zaterdag {day} om 05:45 door Ed Aldus</p>
    <div id="readarea"><h1>Een nieuwe verwachting</h1><p>Vandaag 99 graden.</p>
    <p><strong>{start}</strong> is het 20 graden.</p><p>De dagen daarna 23 graden.</p>
    <div class="weather-reporter-card"><p>Auteursbiografie mag niet mee.</p></div></div>'''


class KrantenTest(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 9, 12, 7, tzinfo=k.TZ)
        self.source = k.parse_source(source_html(), self.now)
        articles = {}
        for key, (unit, low, _high) in k.LENGTH_RULES.items():
            if unit == 'characters':
                prefix = 'Vandaag morgen '
                body = prefix + ('a' * (low - len(prefix) - 1)) + '.'
            else:
                body = 'Vandaag morgen ' + 'weer ' * (low - 3 if low > 3 else 1) + 'zon.'
            articles[key] = {'title': '' if key == 'vk_lang' else 'Regen en zon', 'body': body}
        self.candidate = {
            'sourceId': self.source['id'], 'sourceDate':'2026-09-12', 'publicationDate':'2026-09-13',
            'demoOnly':True, 'author':'Ed Aldus', 'usedParagraphs':[1,2],
            'articles': articles
        }

    def test_extracts_real_article_and_boundary(self):
        self.assertEqual(self.source['eligibleParagraphs'], [1,2])
        self.assertEqual(len(self.source['paragraphs']),3)
        self.assertNotIn('biografie', json.dumps(self.source))

    def test_same_usable_forecast_needs_no_new_edition(self):
        usable = [self.source['paragraphs'][i] for i in self.source['eligibleParagraphs']]
        edition = {'publicationDate': self.source['publicationDate'],
                   'source': {'paragraphs': usable}}
        changed_metadata = copy.deepcopy(self.source)
        changed_metadata['publishedAt'] = '2026-09-12T08:30:00+02:00'
        self.assertTrue(k.edition_matches_source(changed_metadata, edition))
        changed_wording = copy.deepcopy(self.source)
        changed_wording['paragraphs'][1] = changed_wording['paragraphs'][1].replace('20 graden', 'rond de 20 graden')
        edition_with_rond = {'publicationDate': self.source['publicationDate'],
                             'source': {'paragraphs': [usable[0].replace('20 graden', 'rond 20 graden'), usable[1]]}}
        self.assertTrue(k.edition_matches_source(changed_wording, edition_with_rond))
        changed_forecast = copy.deepcopy(self.source)
        changed_forecast['paragraphs'][1] = 'Morgen is het 18 graden.'
        self.assertFalse(k.edition_matches_source(changed_forecast, edition))
        changed_date = copy.deepcopy(self.source)
        changed_date['publicationDate'] = '2026-09-14'
        self.assertFalse(k.edition_matches_source(changed_date, edition))

    def test_valid_candidate(self):
        self.assertEqual(k.validate(self.candidate,self.source,self.now),[])

    def test_outdated_source_rejected(self):
        with self.assertRaises(ValueError): k.parse_source(source_html('11 september 2026'),self.now)

    def test_no_morgen_boundary_rejected(self):
        with self.assertRaises(ValueError): k.parse_source(source_html(start='Later'),self.now)

    def test_ook_morgen_boundary_from_december_source(self):
        source = k.parse_source(
            source_html('3 december 2026', start='Ook morgen'),
            datetime(2026, 12, 3, 7, tzinfo=k.TZ))
        self.assertEqual(source['eligibleParagraphs'], [1, 2])
        self.assertEqual(source['publicationDate'], '2026-12-04')

    def test_combined_today_and_tomorrow_is_not_a_boundary(self):
        with self.assertRaises(ValueError):
            k.parse_source(source_html(start='Vandaag en morgen'), self.now)

    def test_christmas_boundary_selects_the_actual_next_calendar_day(self):
        for day, expected in [(24, [1, 2]), (25, [2])]:
            with self.subTest(day=day):
                html = source_html(f'{day} december 2026', start='Eerste kerstdag')
                html = html.replace('De dagen daarna 23 graden.', 'Tweede kerstdag zijn er wolkenvelden.')
                source = k.parse_source(html, datetime(2026, 12, day, 12, tzinfo=k.TZ))
                self.assertEqual(source['eligibleParagraphs'], expected)
                self.assertEqual(source['publicationDate'], f'2026-12-{day + 1}')

    def test_christmas_boundary_cannot_shift_a_different_day(self):
        for day, start in [(23, 'Eerste kerstdag'), (24, 'Tweede kerstdag'),
                           (25, 'Eerste kerstdag'), (26, 'Tweede kerstdag')]:
            with self.subTest(day=day, start=start):
                with self.assertRaises(ValueError):
                    k.parse_source(source_html(f'{day} december 2026', start=start),
                                   datetime(2026, 12, day, 12, tzinfo=k.TZ))

    def test_ook_op_second_christmas_boundary_from_actual_source(self):
        source = k.parse_source(
            source_html('25 december 2026', start='Ook op tweede kerstdag'),
            datetime(2026, 12, 25, 7, tzinfo=k.TZ))
        self.assertEqual(source['eligibleParagraphs'], [1, 2])
        self.assertEqual(source['publicationDate'], '2026-12-26')

    def test_prefixed_christmas_requires_next_date_and_separate_paragraph(self):
        for day, start in [(24, 'Ook op tweede kerstdag'),
                           (26, 'Ook op tweede kerstdag'),
                           (25, 'Vandaag en ook op tweede kerstdag')]:
            with self.subTest(day=day, start=start):
                with self.assertRaises(ValueError):
                    k.parse_source(source_html(f'{day} december 2026', start=start),
                                   datetime(2026, 12, day, 7, tzinfo=k.TZ))

    def test_new_years_day_boundary_from_actual_source_and_year_rollover(self):
        source = k.parse_source(
            source_html('31 december 2026', start='Nieuwjaarsdag'),
            datetime(2026, 12, 31, 7, tzinfo=k.TZ))
        self.assertEqual(source['eligibleParagraphs'], [1, 2])
        self.assertEqual(source['publicationDate'], '2027-01-01')
        self.assertNotIn(0, source['eligibleParagraphs'])

    def test_new_years_day_precedes_later_morgenavond(self):
        html = source_html('31 december 2026', start='Nieuwjaarsdag').replace('De dagen daarna 23 graden.', 'Morgenavond kan het sneeuwen.')
        source = k.parse_source(html, datetime(2026, 12, 31, 14, tzinfo=k.TZ))
        self.assertEqual(source['eligibleParagraphs'], [1, 2])

    def test_new_years_day_requires_correct_date_and_separate_paragraph(self):
        for day, date, start in [
                ('30 december 2026', (2026, 12, 30), 'Nieuwjaarsdag'),
                ('1 januari 2027', (2027, 1, 1), 'Nieuwjaarsdag'),
                ('31 december 2026', (2026, 12, 31), 'Vandaag en nieuwjaarsdag'),
                ('31 december 2026', (2026, 12, 31), 'Vanavond, voor nieuwjaarsdag')]:
            with self.subTest(day=day, start=start):
                with self.assertRaises(ValueError):
                    k.parse_source(source_html(day, start=start),
                                   datetime(*date, 7, tzinfo=k.TZ))

    def test_next_weekday_boundary_accepted(self):
        source = k.parse_source(source_html(start='Zondag'), self.now)
        self.assertEqual(source['eligibleParagraphs'], [1, 2])

    def test_wrong_weekday_boundary_rejected(self):
        with self.assertRaises(ValueError):
            k.parse_source(source_html(start='Maandag'), self.now)

    def test_day_rollover_including_dst(self):
        for date,expected in [('31 december 2026','2027-01-01'),('28 maart 2026','2026-03-29'),('24 oktober 2026','2026-10-25')]:
            y=int(date.split()[2]);m=k.MONTHS.index(date.split()[1])+1;d=int(date.split()[0])
            source=k.parse_source(source_html(date),datetime(y,m,d,7,tzinfo=k.TZ))
            self.assertEqual(source['publicationDate'],expected)

    def test_today_cannot_be_used(self):
        self.candidate['usedParagraphs']=[0,1]
        self.assertTrue(k.validate(self.candidate,self.source,self.now))

    def test_sunday_must_be_demo(self):
        self.candidate['demoOnly']=False
        self.assertTrue(k.validate(self.candidate,self.source,self.now))

    def test_source_revision_must_match(self):
        self.candidate['sourceId']='old'
        self.assertTrue(k.validate(self.candidate,self.source,self.now))

    def test_length_title_author_and_punctuation(self):
        for field,value in [('title','Een veel te lange titel vandaag'),('body','Vandaag morgen '+ 'regen '*30+'.'),('body','Vandaag morgen regen , zon.')]:
            with self.subTest(field=field,value=value):
                candidate=copy.deepcopy(self.candidate);candidate['articles']['vk_kort'][field]=value
                self.assertTrue(k.validate(candidate,self.source,self.now))
        self.candidate['author']=''
        self.assertTrue(k.validate(self.candidate,self.source,self.now))

    def test_trouw_counts_characters_including_spaces(self):
        candidate=copy.deepcopy(self.candidate)
        candidate['articles']['trouw']['body']='Vandaag ' + 'a' * 890 + '.'
        errors=k.validate(candidate,self.source,self.now)
        self.assertTrue(any('karakters inclusief spaties' in error for error in errors))

    def test_title_rules_follow_newspaper_table(self):
        self.candidate['articles']['ad']['title']='Veel zon maar soms buien'
        self.assertEqual(k.validate(self.candidate,self.source,self.now),[])
        self.candidate['articles']['vk_lang']['title']='Geen titel toegestaan'
        self.assertTrue(k.validate(self.candidate,self.source,self.now))

    def test_natural_opening_does_not_have_to_start_with_today(self):
        body=self.candidate['articles']['ad']['body']
        self.candidate['articles']['ad']['body']=body.replace('Vandaag morgen','Zon en wolken',1)
        self.assertEqual(k.validate(self.candidate,self.source,self.now),[])

    def test_wrong_publication_date_rejected(self):
        self.candidate['publicationDate']='2026-09-14'
        self.assertTrue(k.validate(self.candidate,self.source,self.now))


if __name__=='__main__': unittest.main()
