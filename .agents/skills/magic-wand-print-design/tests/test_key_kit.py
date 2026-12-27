"""Regression checks using real archived and corrected plates, no printer. GPT-6.3 Astra."""
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from xml.etree import ElementTree as ET
from zipfile import ZipFile

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import key_kit as kit


def release(number):
    """Pair the archived slice and its guide without moving files. GPT-6.3 Astra."""
    [out]=kit.CATALOG.parents[2].glob(f'carbon-rod-holders-r{number}-*/exports')
    [plate]=(out/'plate').glob('*-print-only.3mf')
    return out/'assembly-guide.json',plate


class KeyKitTests(unittest.TestCase):
    """Never silently reuse mouse-switch plugs. GPT-6.3 Astra."""

    @classmethod
    def setUpClass(cls):
        cls.old,cls.partial=release(137)
        cls.new,cls.full=release(139)
        cls.corrected=kit.check(cls.new,[cls.full])

    def test_actual_short_plate(self):
        with self.assertRaises(ValueError) as error:
            kit.check(self.old,[self.partial],scope='keys')
        for name in kit.LOCATORS.values():
            self.assertIn(name,str(error.exception))
        self.assertEqual(len(kit.LOCATORS),2)

    def test_only_named_parts_on_explicit_request(self):
        # The old plate remains a valid explicit partial, never the default.
        names=[n for n in kit.plan(self.old,scope='keys') if n not in kit.LOCATORS.values()]
        self.assertEqual(len(names),8)
        self.assertEqual(kit.check(self.old,[self.partial],only=names)['scope'],'partial')
        for wrong in ([],['bad'],names+[names[0]]):
            with self.assertRaises(ValueError):
                kit.plan(self.old,only=wrong)

    def test_real_corrected_plate(self):
        receipt=self.corrected
        self.assertEqual(receipt,json.loads((self.full.parent/'kit.json').read_text()))
        self.assertEqual(len(kit.plan(self.new,scope='keys')),10)
        self.assertEqual(len(receipt['requested']),15)
        self.assertEqual(len(receipt['plates']),1)
        plate=receipt['plates'][0]
        by_name={obj:plate['wall_layers'][i] for i,obj in plate['objects'].items()}
        self.assertEqual(by_name['OP1_Connector_End_Post'],35)
        self.assertEqual(by_name['OP1_Rounded_End_Post'],38)
        self.assertEqual(by_name['Hinge_Pin'],13)
        self.assertNotIn('Lift_Stop_Bar',by_name)

    def test_selected_archive_is_the_checked_one(self):
        verified=self.full.parent/'kit.json'
        self.assertEqual(kit.check(self.new,[self.full],receipt=verified),self.corrected)
        with TemporaryDirectory() as d:
            # Same filename, object list and extrusion paths. Even changes
            # outside the G-code still invalidate the checked package.
            other=Path(d)/self.full.name
            other.write_bytes(self.full.read_bytes())
            with ZipFile(other,'a') as z:
                z.comment=b'changed'
            with self.assertRaisesRegex(ValueError,'checked kit receipt'):
                kit.check(self.new,[other],receipt=verified)

    def test_incomplete_wand_guide(self):
        data=json.loads(self.new.read_text())
        with TemporaryDirectory() as d:
            guide=Path(d)/'g.json'
            for kind in ('xiao','cable'):
                parts=data['print_components'][kind]
                for name in list(parts):
                    parts.remove(name)
                    guide.write_text(json.dumps(data))
                    self.assertEqual(kit.plan(guide,scope='keys'),kit.plan(self.new,scope='keys'))
                    with self.assertRaises(ValueError,msg=name):
                        kit.plan(guide)
                    parts.append(name)

    def test_counts_and_wrong_substitution(self):
        names=self.corrected['requested']
        for i,part in enumerate(names):
            missing=names[:i]+names[i+1:]
            with self.subTest(name=part):
                for bad in (missing,names+[part],missing+[missing[0]]):
                    with self.assertRaises(ValueError):
                        kit.same(names,bad)

    def test_incomplete_guide(self):
        data=json.loads(self.new.read_text())
        with TemporaryDirectory() as d:
            guide=Path(d)/'g.json'
            keys=data['print_components']['keys']
            for name in list(keys):
                keys.remove(name)
                guide.write_text(json.dumps(data))
                with self.assertRaises(ValueError,msg=name):
                    kit.plan(guide,scope='keys')
                keys.append(name)

    def test_end_plug_is_an_extra_once(self):
        name='R142_Rod_End'
        data=json.loads(self.new.read_text())
        trial=data['print_components']['grip'][0]
        with self.assertRaises(ValueError):
            kit.plan(self.new,extras=[name])
        with TemporaryDirectory() as d:
            guide=Path(d)/'guide.json'
            data['print_components']['plug']=[name]
            guide.write_text(json.dumps(data))
            expected=kit.plan(self.new)
            self.assertEqual(kit.plan(guide),expected)
            self.assertEqual(kit.plan(guide,extras=[name,trial]),expected+[name,trial])
            with self.assertRaises(ValueError):
                kit.plan(guide,extras=[name,name])
            with self.assertRaises(ValueError):
                kit.check(guide,[self.full],extras=[name])
            data['print_components']['plug']=[expected[0]]
            guide.write_text(json.dumps(data))
            with self.assertRaises(ValueError):
                kit.plan(guide,extras=[expected[0]])

    def test_grips_are_optional(self):
        trial=json.loads(self.new.read_text())['print_components']['grip'][0]
        self.assertNotIn(trial,kit.plan(self.new))
        self.assertEqual(kit.plan(self.new,extras=[trial]),kit.plan(self.new)+[trial])
        with self.assertRaises(ValueError):
            kit.plan(self.new,extras=['Pin_Clip'])

    def test_legacy_and_partial_guides(self):
        def guide(number):
            [path]=kit.CATALOG.parents[2].glob(f'carbon-rod-holders-r{number}-*/exports/assembly-guide.json')
            return path
        # The four-key build predates comparison sleeves. The R123 and
        # R130 exports only described the part requested at the time.
        self.assertEqual(len(kit.plan(guide(118),scope='keys')),11)
        for number,name in ((123,'Touch_Paddle'),(130,'DFR_Clip_Left')):
            self.assertEqual(kit.plan(guide(number),only=[name]),[name])
            with self.assertRaises(ValueError):
                kit.plan(guide(number),scope='keys')

    def test_no_plate_or_repeated_plate(self):
        for files in ([],[self.full,self.full]):
            with self.assertRaises(ValueError):
                kit.check(self.new,files)

    def test_no_wall_or_one_layer(self):
        def layer(k):
            return (f'; CHANGE_LAYER\n; OBJECT_ID: {k}\n; start printing object, unique label id: {k}\n'
                    f'; FEATURE: Outer wall\nG1 X0 Y2 E0.7\n; stop printing object, unique label id: {k}\n')
        raw='M83\n'+layer(1)*2
        ids={'1':'test'}
        self.assertEqual(kit.deposition(raw,ids),{'1':2})
        for bad in ('M83\n'+layer(1),raw.replace('E0.7','E0'),raw.replace('Outer wall','Brim'),
                    raw.replace('M83','M82'),raw.replace('OBJECT_ID: 1','OBJECT_ID: 2')):
            with self.assertRaises(ValueError):
                kit.deposition(bad,ids)

    def test_skipped_or_duplicate_id(self):
        xml='Metadata/slice_info.config'
        with ZipFile(self.full) as z:
            original=z.read(xml)
        with TemporaryDirectory() as d:
            plate=Path(d)/'candidate.3mf'
            for field in ('skipped','identify_id'):
                doc=ET.fromstring(original)
                obj=doc.findall('plate/object')
                obj[3].set(field,'true' if field=='skipped' else obj[4].get(field))
                with ZipFile(plate,'w') as z:
                    z.writestr(xml,ET.tostring(doc))
                    z.writestr('Metadata/plate_1.gcode','')
                with self.assertRaisesRegex(ValueError,'Invalid or skipped'):
                    kit.check(self.new,[plate])


if __name__=='__main__':
    unittest.main()
