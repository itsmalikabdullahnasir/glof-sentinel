"""Read the HKH-PK-2020 glacial lake inventory (Zenodo 10.5281/zenodo.15476013, CC BY 4.0).

The Zenodo page describes the data as EPSG:4326, but the file is in UTM zone 43N.
The projection is therefore read from the .prj file, never assumed.
"""

import io
import logging
import zipfile
from pathlib import Path

import shapefile
from pyproj import CRS
from shapely import make_valid
from shapely.geometry import shape
from shapely.geometry.base import BaseGeometry

PREFIX = "HKH-PK/HKH-PK."


def load_inventory(path: Path) -> tuple[CRS, dict[int, BaseGeometry]]:
    """Return the inventory CRS and lake polygons keyed by OBJECTID_1."""
    with zipfile.ZipFile(path) as archive:
        crs = CRS.from_wkt(archive.read(PREFIX + "prj").decode())
        parts = {ext: io.BytesIO(archive.read(PREFIX + ext)) for ext in ("shp", "dbf", "shx")}
    # One source polygon has orphaned holes; pyshp warns but still returns it.
    logging.getLogger("shapefile").setLevel(logging.ERROR)
    lakes = {}
    for item in shapefile.Reader(**parts).iterShapeRecords():
        geom = shape(item.shape.__geo_interface__)
        lakes[item.record["OBJECTID_1"]] = geom if geom.is_valid else make_valid(geom)
    return crs, lakes
